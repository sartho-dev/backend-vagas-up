import { afterAll, beforeAll, expect, test } from "vitest";
import { BcryptPasswordHasher } from "../../../src/shared/services/PasswordHasher";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { AppDataSource as db } from "../../../src/shared/database/data-source";
import { accountRoutes } from "../../../src/modules/public/account";
import { errorHandler } from "../../../src/shared/middleware/errorHandler";
import type { Container } from "../../../src/shared/container";

beforeAll(async () => { if (!db.isInitialized) await db.initialize(); });
afterAll(async () => { if (db.isInitialized) await db.destroy(); });

test("Exclusão exige senha e remove candidaturas e alertas", async () => {
  const uid = randomUUID();
  const company = randomUUID();
  const user = randomUUID();
  const vacancy = randomUUID();
  const auth = { accountId: user, role: "student" };
  const authenticate: RequestHandler = (_req, res, next) => { res.locals.auth = auth; next(); };
  const app = express();
  app.use(express.json(), accountRoutes({ authenticate } as Container), errorHandler);
  const client = request(app);
  try {
    await db.query(`INSERT INTO advertisers(id,type,document,display_name,contact_email,contact_phone,verification)
      VALUES($1,'PJ',left($2::text,14),'Empresa teste',$2,'67999999999','verificado')`, [company,company+'@example.invalid']);
    await db.query(`INSERT INTO responsibles(id,advertiser_id,name,email,password_hash)
      VALUES($1,$2,'Teste',$3,'!')`,[uid,company,uid+'@example.invalid']);
    await db.query(`INSERT INTO students(id,cpf,name,email,password_hash,birth_date,terms_accepted_at,privacy_accepted_at,city,education_level,visibility)
      VALUES($1,left($2::text,11),'Joana Teste',$2,'!','2001-01-01',now(),now(),'Campo Grande','medio_completo','oculto')`,[user,user+'@example.invalid']);
    await db.query(`INSERT INTO vacancies(id,advertiser_id,created_by,type,title,description,modality,city,work_hours,min_education,reference_code,situation,published_at,expires_at)
      VALUES($1,$2,$3,'emprego','Analista','Descrição','remoto','Campo Grande',40,'medio_completo',$4,'aberta',now(),now()+interval '1 day')`,[vacancy,company,uid,vacancy.slice(0,10)]);
    await db.query("UPDATE students SET password_hash=$1 WHERE id=$2", [await new BcryptPasswordHasher().hash("senha-teste"), user]);
    await db.query("INSERT INTO applications(student_id,vacancy_id) VALUES ($1,$2)", [user,vacancy]);
    await client.get("/students/me/vacancy-alert").expect(200);
    await client.delete("/account").send({confirm:"EXCLUIR",password:"errada"}).expect(403);
    await client.delete("/account").send({confirm:"EXCLUIR",password:"senha-teste"}).expect(204);
    expect(await db.query("SELECT id FROM students WHERE id=$1", [user])).toHaveLength(0);
  } finally {
    await db.query("DELETE FROM applications WHERE student_id=$1",[user]);
    await db.query("DELETE FROM vacancies WHERE id=$1",[vacancy]);
    await db.query("DELETE FROM responsibles WHERE id=$1",[uid]);
    await db.query("DELETE FROM advertisers WHERE id=$1",[company]);
    await db.query("DELETE FROM students WHERE id=$1",[user]);
  }
});
