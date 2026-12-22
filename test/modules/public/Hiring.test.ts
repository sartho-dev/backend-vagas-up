import { afterAll, beforeAll, expect, test } from "vitest";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { AppDataSource as db } from "../../../src/shared/database/data-source";
import { hiringRoutes } from "../../../src/modules/public/hiring";
import { errorHandler } from "../../../src/shared/middleware/errorHandler";
import type { Container } from "../../../src/shared/container";

beforeAll(async () => { if (!db.isInitialized) await db.initialize(); });
afterAll(async () => { if (db.isInitialized) await db.destroy(); });

test("Candidatura respeita visibilidade, autoria, etapas e vagas disponíveis", async () => {
  const uid = randomUUID();
  const company = randomUUID();
  const user = randomUUID();
  const vacancy = randomUUID();
  let auth = { accountId: user, role: "student" };
  const authenticate: RequestHandler = (_req, res, next) => { res.locals.auth = auth; next(); };
  const app = express();
  app.use(express.json(), hiringRoutes({ authenticate } as Container), errorHandler);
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
    const route = '/students/me/applications';
    const sent = await client.post(route).send({vacancyId:vacancy}).expect(200);
    await client.post(route).send({vacancyId:vacancy}).expect(409);
    const list = '/vacancies/'+vacancy+'/applications';
    await client.get(list).expect(403);
    auth = {accountId:uid,role:'responsible'};
    await client.get('/talent/'+user).expect(404);
    const received = await client.get(list).expect(200);
    expect(received.body.data[0].candidate).not.toHaveProperty('cpf');
    const item = list+'/'+sent.body.data.id;
    await client.patch(item).send({situation:'aprovada'}).expect(409);
    await client.patch(item).send({situation:'entrevista'}).expect(200);
    await client.patch(item).send({situation:'aprovada'}).expect(200);
    auth = {accountId:user,role:'student'};
    const stages = await client.get(route).expect(200);
    expect(stages.body.data[0].situation).toBe('aprovada');
    const notifications = (await client.get('/notifications').expect(200)).body.data;
    expect(notifications.total).toBe(2);
    await client.patch('/notifications/'+notifications.items[0].id+'/read').expect(204);
    expect((await db.query('SELECT situation FROM vacancies WHERE id=$1',[vacancy]))[0].situation).toBe('encerrada');
  } finally {
    await db.query('DELETE FROM notifications WHERE owner_id IN ($1,$2)',[uid,user]);
    await db.query('DELETE FROM students WHERE id=$1',[user]);
    await db.query('DELETE FROM vacancies WHERE id=$1',[vacancy]);
    await db.query('DELETE FROM responsibles WHERE id=$1',[uid]);
    await db.query('DELETE FROM advertisers WHERE id=$1',[company]);
  }
});
