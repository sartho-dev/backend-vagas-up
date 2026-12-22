import webpush from "web-push";
import { AppDataSource as db } from "../../shared/database/data-source";
import { filters, openVacancies } from "./vacancies";

async function run() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) throw new Error("Configure VAPID");
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  await db.initialize();
  // Também encerra as vagas expiradas quando o agendador é executado.
  const runner = db.createQueryRunner();
  await runner.connect();
  try {
    const [lock] = await runner.query("SELECT pg_try_advisory_lock(1798000000) AS acquired");
    if (!lock.acquired) return;
    await runner.query(`UPDATE vacancies SET situation='encerrada',closed_at=now()
      WHERE situation='aberta' AND expires_at <= now()`);
    const alerts = await runner.query(`SELECT a.*, now() AS until FROM vacancy_alerts a
      INNER JOIN students s ON s.id = a.student_id WHERE s.active`);
    for (const a of alerts) {
      const match = await openVacancies(filters.parse(a.filters))
        .andWhere("v.publishedAt > :since AND v.publishedAt <= :until", { since: a.checked_at, until: a.until })
        .getExists();
      if (match) {
        try {
          await webpush.sendNotification({ endpoint: a.endpoint, keys: a.keys },
            JSON.stringify({ filters: a.filters }), { TTL: 3600, timeout: 10000 });
        } catch (err) {
          const status = (err as {statusCode?: number}).statusCode;
          if (status === 410 || status === 404) {
            await runner.query("DELETE FROM vacancy_alerts WHERE student_id=$1 AND endpoint=$2", [a.student_id, a.endpoint]);
          } else {
            console.warn("Falha ao enviar alerta", status);
            process.exitCode = 1;
          }
          continue;
        }
      }
      await runner.query("UPDATE vacancy_alerts SET checked_at=$1 WHERE student_id=$2 AND checked_at=$3",
        [a.until, a.student_id, a.checked_at]);
    }
  } finally {
    await runner.release();
    await db.destroy();
  }
}

run().catch(() => {
  console.error("Falha na rotina de alertas. Confira banco, migrações e configuração VAPID.");
  process.exitCode = 1;
});
