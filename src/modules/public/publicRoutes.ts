import { Router } from "express";
import { z } from "zod";
import type { Container } from "../../shared/container";
import { AppDataSource as db } from "../../shared/database/data-source";
import { AccountRole, getAuth } from "../auth/types/AccountRole";
import { authorize } from "../auth/middleware/authorize";
import { WORK_HOURS_UNIT } from "../vacancy/types/VacancyEnums";
import { alertsRouter, filters, openVacancies } from "./vacancies";

const https = z.url({ protocol: /^https$/ }).max(2048);
const campaign = z.object({
  sponsor: z.string().trim().min(1).max(150),
  imageUrl: https, link: https, position: z.enum(["topo", "lateral", "rodape"]),
  startsOn: z.iso.date(), endsOn: z.iso.date(),
  monthlyValue: z.number().nonnegative().nullable().optional(),
}).strict();
const today = `(now() AT TIME ZONE 'America/Campo_Grande')::date`;
const active = `${today} BETWEEN "startsOn" AND "endsOn"`;
const id = z.uuid();
const invalid = { message: "Confira os dados informados." };

export function publicRoutes(container: Container) {
  const router = Router();
  router.use("/students/me/vacancy-alert", container.authenticate, authorize(AccountRole.STUDENT), alertsRouter());
  router.get("/public/vacancies{/:slug}", async (req, res) => {
    const parsed = filters.extend({ page: z.coerce.number().int().min(1).max(100000).default(1) }).safeParse(req.query);
    if (!parsed.success) return res.status(400).json(invalid);
    const { page } = parsed.data;
    const query = openVacancies(parsed.data).leftJoinAndSelect("v.course", "c")
      .addSelect(["a.displayName", "a.verification", "a.id"])
      .orderBy("v.publishedAt", "DESC").addOrderBy("v.id", "ASC");
    const slug = req.params.slug;
    if (slug) {
      if (!id.safeParse(slug).success) return res.sendStatus(404);
      query.andWhere("v.id = :slug", { slug });
    }
    const [rows, total] = await query.take(20).skip(slug ? 0 : (page - 1) * 20).getManyAndCount();
    const items = rows.map(v => ({
      id: v.id, slug: v.id, title: v.title, type: v.type, modality: v.modality,
      city: v.city, workHours: v.workHours, workHoursUnit: WORK_HOURS_UNIT[v.type],
      minEducation: v.minEducation, requiresAdult: v.requiresAdult, positions: v.positions,
      compensation: v.compensation, deadline: v.deadline, publishedAt: v.publishedAt,
      advertiserName: v.advertiser.displayName, advertiserVerified: v.advertiser.verification === "verificado",
      ...(slug && { description: v.description, requirements: v.requirements, benefits: v.benefits,
        schedule: v.schedule, courseId: v.courseId, courseName: v.course?.name ?? null, expiresAt: v.expiresAt }),
    }));
    if (!slug) return res.json({ status: "success", data: { items, total, page, limit: 20 } });
    return items.length ? res.json({ status: "success", data: { vacancy: items[0] } }) : res.sendStatus(404);
  });

  router.get("/public/sponsorships", async (_req, res) => {
    const rows = await db.query(`SELECT id, sponsor, "imageUrl", link, position, 'Patrocinado' AS label
      FROM sponsorships WHERE ${active} ORDER BY "startsOn" DESC, id`);
    res.json({ status: "success", data: rows });
  });
  const admin = Router();
  router.use("/admin/sponsorships", container.authenticate, authorize(AccountRole.ADMIN), admin);
  admin.get("/", async (req, res) => {
    const page = Math.max(1, Math.min(100000, parseInt(String(req.query.page)) || 1));
    const limit = Math.max(1, Math.min(100, parseInt(String(req.query.limit)) || 100));
    const items = await db.query(`SELECT *, ${active} AS "activeToday" FROM sponsorships
      ORDER BY "createdAt" DESC LIMIT $1 OFFSET $2`, [limit, (page - 1) * limit]);
    const [count] = await db.query("SELECT count(*)::int AS total FROM sponsorships");
    res.json({ status: "success", data: { items, total: count.total, limit, page } });
  });
  admin.post("/", async (req, res) => {
    const parsed = campaign.safeParse(req.body);
    if (!parsed.success || parsed.data.startsOn > parsed.data.endsOn) return res.status(400).json(invalid);
    const d = parsed.data;
    const [row] = await db.query(`INSERT INTO sponsorships
      (sponsor, "imageUrl", link, position, "startsOn", "endsOn", "monthlyValue", "createdBy")
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *, ${active} AS "activeToday"`,
      [d.sponsor, d.imageUrl, d.link, d.position, d.startsOn, d.endsOn, d.monthlyValue, getAuth(res).accountId]);
    res.status(201).json({ status: "success", data: row });
  });
  admin.patch("/:id", async (req, res) => {
    const parsed = campaign.partial().safeParse(req.body);
    if (!id.safeParse(req.params.id).success || !parsed.success) return res.status(400).json(invalid);
    // Apenas campos validados pelo schema estrito entram nos identificadores.
    const changes = Object.entries(parsed.data);
    if (!changes.length) return res.status(400).json(invalid);
    const fields = changes.map(([key], i) => `"${key}" = $${i + 3}`).join(", ");
    try {
      const [rows] = await db.query(`UPDATE sponsorships SET "updatedAt" = now(), "updatedBy" = $2, ${fields}
        WHERE id = $1 RETURNING *, ${active} AS "activeToday"`,
        [req.params.id, getAuth(res).accountId, ...changes.map(([, value]) => value)]);
      return rows.length ? res.json({ status: "success", data: rows[0] }) : res.sendStatus(404);
    } catch (err) {
      if ((err as {code?: string}).code === "23514") return res.status(400).json(invalid);
      throw err;
    }
  });
  admin.delete("/:id", async (req, res) => {
    if (!id.safeParse(req.params.id).success) return res.status(400).json(invalid);
    await db.query("DELETE FROM sponsorships WHERE id = $1", [req.params.id]);
    res.sendStatus(204);
  });
  return router;
}
