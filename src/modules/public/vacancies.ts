import { Router } from "express";
import { z } from "zod";
import { AppDataSource as db } from "../../shared/database/data-source";
import { VacancyType } from "../../shared/types/VacancyType";
import { getAuth } from "../auth/types/AccountRole";
import { EducationLevel, EDUCATION_LEVEL_ORDER } from "../student/types/StudentEnums";
import { Vacancy } from "../vacancy/schema/Vacancy.schema";
import { VacancyModality, VacancySituation } from "../vacancy/types/VacancyEnums";

export const filters = z.object({
  keyword: z.string().trim().max(150).optional(),
  type: z.enum(VacancyType).optional(),
  modality: z.enum(VacancyModality).optional(),
  minEducation: z.enum(EducationLevel).optional(),
  courseId: z.uuid().optional(),
});

export function openVacancies(f: z.infer<typeof filters>) {
  const query = db.getRepository(Vacancy).createQueryBuilder("v")
    .innerJoin("v.advertiser", "a", "a.active = true")
    .where("v.situation = :open", { open: VacancySituation.OPEN })
    .andWhere("v.publishedAt <= now() AND v.expiresAt > now()")
    .andWhere("(v.deadline IS NULL OR v.deadline >= now())");
  if (f.keyword) query.andWhere("strpos(lower(concat_ws(' ', v.title, v.description, a.displayName)), lower(:keyword)) > 0", { keyword: f.keyword });
  if (f.type) query.andWhere("v.type = :type", { type: f.type });
  if (f.modality) query.andWhere("v.modality = :modality", { modality: f.modality });
  if (f.courseId) query.andWhere("v.courseId = :course", { course: f.courseId });
  if (f.minEducation) query.andWhere("v.minEducation IN (:...levels)", {
    levels: EDUCATION_LEVEL_ORDER.slice(0, EDUCATION_LEVEL_ORDER.indexOf(f.minEducation) + 1),
  });
  return query;
}

const subscription = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.port &&
      ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(url.hostname);
  }),
  keys: z.object({ auth: z.base64url().length(22), p256dh: z.base64url().length(87) }),
  filters,
});

export function alertsRouter() {
  const router = Router();
  router.get("/", async (_req, res) => {
    const [row] = await db.query("SELECT filters FROM vacancy_alerts WHERE student_id=$1", [getAuth(res).accountId]);
    res.set("Cache-Control", "no-store").json({ status: "success", data: { filters: row?.filters ?? null } });
  });
  router.put("/", async (req, res) => {
    if (!process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_SUBJECT) return res.sendStatus(503);
    const parsed = subscription.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const { endpoint, keys, filters } = parsed.data;
    try {
      await db.query(`INSERT INTO vacancy_alerts(student_id, endpoint, keys, filters)
        VALUES ($1,$2,$3,$4) ON CONFLICT (student_id) DO UPDATE SET endpoint=$2,
        keys=$3, filters=$4, checked_at=now()`, [getAuth(res).accountId, endpoint, keys, filters]);
    } catch (err) {
      if ((err as { code?: string }).code === "23505") return res.sendStatus(409);
      throw err;
    }
    res.sendStatus(204);
  });
  router.delete("/", async (_req, res) => {
    await db.query("DELETE FROM vacancy_alerts WHERE student_id=$1", [getAuth(res).accountId]);
    res.sendStatus(204);
  });
  return router;
}
