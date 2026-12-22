import { Router, Response } from "express";
import { EntityManager } from "typeorm";
import { z } from "zod";
import type { Container } from "../../shared/container";
import { AppDataSource as db } from "../../shared/database/data-source";
import { AppError } from "../../shared/errors/AppError";
import { BcryptPasswordHasher } from "../../shared/services/PasswordHasher";
import { AccountRole, getAuth } from "../auth/types/AccountRole";
import { authorize } from "../auth/middleware/authorize";
import { EDUCATION_LEVEL_ORDER } from "../student/types/StudentEnums";

const ok = (res: Response, data: unknown) => res.json({ status: "success", data });
const uuid = z.uuid();
const pagination = z.object({page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)});
const summary = `s.id,s.name,s.city,s.education_level AS "educationLevel",s.visibility,s.photo_url AS "photoUrl",s.bio,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'level',f.level,'courseId',f.course_id,
    'courseName',c.name,'institution',f.institution,'status',f.status,'startDate',f.start_date,'endDate',f.end_date)
    ORDER BY f.created_at DESC) FROM formations f LEFT JOIN courses c ON c.id=f.course_id WHERE f.student_id=s.id),'[]') AS formations`;
const details = `${summary},s.email,s.resume_url AS "resumeUrl",
  coalesce((SELECT jsonb_agg(jsonb_build_object('number',p.number,'isWhatsapp',p.is_whatsapp))
    FROM student_phones p WHERE p.student_id=s.id),'[]') AS phones`;
const application = `a.id,a.vacancy_id AS "vacancyId",a.situation,a.note,a.created_at AS "createdAt",a.history`;
const studentView = `SELECT ${application},v.title AS "vacancyTitle",v.type AS "vacancyType",
  v.city AS "vacancyCity",e.display_name AS "advertiserName" FROM applications a
  JOIN vacancies v ON a.vacancy_id=v.id JOIN advertisers e ON v.advertiser_id=e.id`;
const companyView = `SELECT ${application},row_to_json(profile) AS candidate FROM applications a
  JOIN LATERAL (SELECT ${details} FROM students s WHERE s.id=a.student_id AND s.active) profile ON true`;
const eligible = "s.active AND s.visibility IN ('publico','so_verificados')";
const adult = "s.birth_date <= (current_date - interval '18 years')::date";

async function company(id: string, verified = false, tx = db.manager) {
  const [row] = await tx.query(`SELECT e.id,e.display_name,e.verification FROM advertisers e
    JOIN responsibles r ON r.advertiser_id=e.id WHERE r.id=$1 AND r.active AND e.active`, [id]);
  if (!row || (verified && row.verification !== "verificado")) throw new AppError("Acesso restrito à empresa verificada.", 403);
  return row;
}

async function notifyCompany(tx: EntityManager, vacancy: string, text: string) {
  await tx.query(`INSERT INTO notifications(owner_id,role,type,text,link)
    SELECT r.id,'responsible','new_application',$2,'/vagas/' || v.id || '/candidaturas'
    FROM vacancies v JOIN responsibles r ON v.advertiser_id=r.advertiser_id WHERE v.id=$1 AND r.active`, [vacancy, text]);
}

export function hiringRoutes(container: Container) {
  const router = Router();
  const student = [container.authenticate, authorize(AccountRole.STUDENT)];
  const responsible = [container.authenticate, authorize(AccountRole.RESPONSIBLE)];
  const both = [container.authenticate, authorize(AccountRole.STUDENT, AccountRole.RESPONSIBLE)];

  router.get("/public/students", async (req, res) => {
    const {page,limit} = pagination.parse(req.query);
    const where = `s.active AND s.visibility='publico' AND ${adult}`;
    const items = await db.query(`SELECT split_part(trim(s.name),' ',1) AS name, s.city,
      s.photo_url AS "photoUrl",s.education_level AS "educationLevel",
      (SELECT jsonb_build_object('level',f.level,'courseName',c.name,'institution',f.institution,'status',f.status)
       FROM formations f LEFT JOIN courses c ON c.id=f.course_id WHERE f.student_id=s.id
       ORDER BY f.created_at DESC LIMIT 1) AS "principalFormation"
      FROM students s WHERE ${where} ORDER BY s.created_at DESC,s.id LIMIT $1 OFFSET $2`,[limit,(page-1)*limit]);
    const [{total}] = await db.query(`SELECT count(*)::int AS total FROM students s WHERE ${where}`);
    const courseTotals = await db.query(`SELECT c.id AS "courseId",c.name AS "courseName",count(DISTINCT s.id)::int AS "total"
      FROM students s JOIN formations f ON f.student_id=s.id JOIN courses c ON c.id=f.course_id
      WHERE s.active GROUP BY c.id HAVING count(DISTINCT s.id)>=5 ORDER BY c.name`);
    ok(res,{items,total,page,limit,courseTotals});
  });

  router.get("/students/me/applications", ...student, async (_req,res) => {
    ok(res,await db.query(`${studentView} WHERE a.student_id=$1 ORDER BY a.created_at DESC`,[getAuth(res).accountId]));
  });
  router.post("/students/me/applications", ...student, async (req,res) => {
    const id = getAuth(res).accountId;
    const vacancy = uuid.parse(req.body?.vacancyId);
    const row = await db.transaction(async tx => {
      const [v] = await tx.query(`SELECT v.* FROM vacancies v JOIN advertisers e ON e.id=v.advertiser_id
        WHERE v.id=$1 AND e.active AND v.situation='aberta' AND v.published_at<=now() AND v.expires_at>now()
        AND (v.deadline IS NULL OR v.deadline>=now()) FOR UPDATE OF v`,[vacancy]);
      if (!v) throw new AppError("Vaga indisponível.",409);
      const [s] = await tx.query(`SELECT s.education_level,s.birth_date <= (current_date - interval '16 years')::date AS sixteen,${adult} AS adult FROM students s WHERE s.id=$1 AND active FOR SHARE`,[id]);
      if (!s || (!s.sixteen && v.type !== "jovem_aprendiz") || (v.requires_adult && !s.adult) || EDUCATION_LEVEL_ORDER.indexOf(s.education_level)<EDUCATION_LEVEL_ORDER.indexOf(v.min_education))
        throw new AppError("Confira a escolaridade e os requisitos da vaga.",403);
      if (v.type==="estagio" && !(await tx.query(`SELECT 1 FROM formations WHERE student_id=$1
        AND status='em_andamento' AND ($2::uuid IS NULL OR course_id=$2)`,[id,v.course_id])).length)
        throw new AppError("O estágio exige formação em andamento compatível.",403);
      const [inserted] = await tx.query(`INSERT INTO applications(student_id,vacancy_id) VALUES($1,$2)
        ON CONFLICT DO NOTHING RETURNING id`,[id,vacancy]);
      if (!inserted) throw new AppError("Você já se candidatou a esta vaga.",409);
      await notifyCompany(tx,vacancy,"Nova candidatura para " + v.title);
      return (await tx.query(`${studentView} WHERE a.id=$1`,[inserted.id]))[0];
    });
    ok(res,row);
  });

  router.get("/vacancies/:vacancy/applications", ...responsible, async (req,res) => {
    const owner = await company(getAuth(res).accountId);
    const vacancy = uuid.parse(req.params.vacancy);
    const rows = await db.query(`${companyView} JOIN vacancies v ON a.vacancy_id=v.id
      WHERE v.id=$1 AND v.advertiser_id=$2 ORDER BY a.created_at DESC`,[vacancy,owner.id]);
    ok(res,rows);
  });

  async function change(res: Response, id: string, situation: string, note: string|null, vacancy?: string) {
    const { accountId,role } = getAuth(res);
    const row = await db.transaction(async tx => {
      const [v] = await tx.query(`SELECT v.* FROM vacancies v JOIN applications a ON a.vacancy_id=v.id
        WHERE a.id=$1 AND ($2::uuid IS NULL OR v.id=$2) FOR UPDATE OF v`,[id,vacancy ?? null]);
      if (!v) throw new AppError("Candidatura não encontrada.",404);
      const [a] = await tx.query("SELECT * FROM applications WHERE id=$1 FOR UPDATE",[id]);
      if (!a || (vacancy ? (await company(accountId,false,tx)).id !== v.advertiser_id : a.student_id !== accountId))
        throw new AppError("Sem acesso à candidatura.",403);
      const next: Record<string,string[]> = { em_analise:["entrevista","rejeitada","cancelada"], entrevista:["aprovada","rejeitada","cancelada"] };
      if (!next[a.situation]?.includes(situation) || (vacancy && v.situation !== "aberta"))
        throw new AppError("Etapa indisponível. Atualize a página.",409);
      const history = { id: crypto.randomUUID(), previousSituation:a.situation, newSituation:situation,
        changedBy:{id:accountId,role},note,changedAt:new Date() };
      await tx.query("UPDATE applications SET situation=$2,note=$3,history=history || $4::jsonb WHERE id=$1",
        [id,situation,note,JSON.stringify([history])]);
      if (vacancy) {
        await tx.query(`INSERT INTO notifications(owner_id,role,type,text,link)
          VALUES($1,'student','application_status',$2,'/candidaturas')`,[a.student_id,v.title + " · " + situation]);
        if (situation === "aprovada") await tx.query(`UPDATE vacancies SET situation='encerrada',closed_at=now()
          WHERE id=$1 AND positions <= (SELECT count(*) FROM applications WHERE vacancy_id=$1 AND situation='aprovada')`,[vacancy]);
      } else await notifyCompany(tx,v.id,"Candidatura cancelada em " + v.title);
      return (await tx.query(`${vacancy ? companyView : studentView} WHERE a.id=$1`,[id]))[0];
    });
    ok(res,row);
  }
  router.post("/students/me/applications/:id/cancel", ...student, async (req,res) => {
    await change(res,uuid.parse(req.params.id),"cancelada",null);
  });
  router.patch("/vacancies/:vacancy/applications/:id", ...responsible, async (req,res) => {
    const data = z.object({ situation:z.enum(["entrevista","aprovada","rejeitada"]),note:z.string().trim().max(1000).nullish() }).parse(req.body);
    await change(res,uuid.parse(req.params.id),data.situation,data.note ?? null,uuid.parse(req.params.vacancy));
  });

  router.get("/notifications", ...both, async (req,res) => {
    const {accountId,role} = getAuth(res);
    const {page,limit} = pagination.parse(req.query);
    const items = await db.query(`SELECT id,type,text,link,read_at AS "readAt",created_at AS "createdAt"
      FROM notifications WHERE owner_id=$1 AND role=$2 ORDER BY created_at DESC LIMIT $3 OFFSET $4`,
      [accountId,role,limit,(page-1)*limit]);
    const [{total}] = await db.query("SELECT count(*)::int AS total FROM notifications WHERE owner_id=$1 AND role=$2",[accountId,role]);
    ok(res,{items,total,page,limit});
  });
  router.patch("/notifications/:id/read", ...both, async (req,res) => {
    const {accountId,role} = getAuth(res);
    await db.query("UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE owner_id=$1 AND role=$2 AND id=$3",
      [accountId,role,uuid.parse(req.params.id)]);
    res.sendStatus(204);
  });
  router.get("/talent", ...responsible, async (req,res) => {
    await company(getAuth(res).accountId,true);
    const {keyword,city,courseId,educationLevel,page,limit} = pagination.extend({
      keyword:z.string().max(150).optional(), city:z.string().max(120).optional(),
      courseId:uuid.optional(),educationLevel:z.string().max(50).optional(),
    }).parse(req.query);
    const where = `${eligible} AND strpos(lower(concat_ws(' ',s.name,s.bio)),lower($1))>0 AND strpos(lower(s.city),lower($2))>0
      AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM formations WHERE student_id=s.id AND course_id=$3))
      AND ($4::text IS NULL OR s.education_level::text=$4)`;
    const params = [keyword ?? "",city ?? "",courseId ?? null,educationLevel ?? null];
    const items = await db.query(`SELECT ${summary} FROM students s WHERE ${where} ORDER BY s.id LIMIT $5 OFFSET $6`,[...params,limit,(page-1)*limit]);
    const [{total}] = await db.query(`SELECT count(*)::int AS total FROM students s WHERE ${where}`,params);
    ok(res,{items,total,page,limit});
  });
  router.get("/talent/:id", ...responsible, async (req,res) => {
    await company(getAuth(res).accountId,true);
    const [row] = await db.query(`SELECT ${details} FROM students s WHERE s.id=$1 AND ${eligible}`,[uuid.parse(req.params.id)]);
    if (!row) throw new AppError("Perfil indisponível.",404);
    ok(res,row);
  });
  router.post("/talent/:id/contacts", ...responsible, async (req,res) => {
    const owner = await company(getAuth(res).accountId,true);
    const text = z.string().trim().min(1).max(500).parse(req.body?.message);
    const rows = await db.query(`INSERT INTO notifications(owner_id,role,type,text,link)
      SELECT s.id,'student','advertiser_contact',$2,'/contatos' FROM students s WHERE s.id=$1 AND ${eligible} RETURNING id`,
      [uuid.parse(req.params.id),owner.display_name + " · " + text]);
    if (!rows.length) throw new AppError("Perfil indisponível.",404);
    res.sendStatus(204);
  });
  router.delete("/account", ...both, async (req,res) => {
    const {accountId,role} = getAuth(res);
    const data = z.object({confirm:z.literal("EXCLUIR"),password:z.string().min(1).max(256)}).parse(req.body);
    await db.transaction(async tx => {
      const candidate = role === AccountRole.STUDENT;
      const [owner] = await tx.query(candidate ?
        "SELECT password_hash FROM students WHERE id=$1 AND active FOR UPDATE" :
        "SELECT password_hash,advertiser_id FROM responsibles WHERE id=$1 AND active FOR UPDATE",[accountId]);
      if (!owner || !(await new BcryptPasswordHasher().verify(data.password,owner.password_hash)))
        throw new AppError("Senha incorreta.",403);
      await tx.query("DELETE FROM sessions WHERE account_id=$1 AND account_type=$2",[accountId,role]);
      await tx.query("DELETE FROM single_use_tokens WHERE account_id=$1 AND account_type=$2",[accountId,role]);
      await tx.query("DELETE FROM notifications WHERE owner_id=$1 AND role=$2",[accountId,role]);
      if (candidate) {
        await tx.query("DELETE FROM students WHERE id=$1",[accountId]);
      } else {
        await tx.query("SELECT id FROM advertisers WHERE id=$1 FOR UPDATE",[owner.advertiser_id]);
        await tx.query(`UPDATE responsibles SET active=false,name='Conta removida',email=id::text || '@deleted.invalid',
          password_hash='!' WHERE id=$1`,[accountId]);
        if (!(await tx.query("SELECT 1 FROM responsibles WHERE advertiser_id=$1 AND active",[owner.advertiser_id])).length) {
          await tx.query(`UPDATE vacancies SET situation='encerrada',closed_at=now() WHERE advertiser_id=$1 AND situation<>'encerrada'`,[owner.advertiser_id]);
          await tx.query("DELETE FROM single_use_tokens WHERE advertiser_id=$1",[owner.advertiser_id]);
          await tx.query(`UPDATE advertisers SET active=false,display_name='Empresa removida',legal_name=null,
            contact_email='deleted@deleted.invalid',contact_phone='',site=null,document=left(md5(id::text),14),
            rejection_reason=null WHERE id=$1`,[owner.advertiser_id]);
        }
      }
    });
    res.sendStatus(204);
  });
  return router;
}
