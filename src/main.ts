import { config } from "./shared/config";
process.env.TZ = config.timezone;

import { App } from "./App";
import { buildContainer } from "./shared/container";
import { AppDataSource } from "./shared/database/data-source";
import { startDailyJobs } from "./shared/jobs/dailyJobs";

async function bootstrap() {
  //banco inicializado
  await AppDataSource.initialize();

  //objetos são contruidos
  const container = buildContainer();

  //App recebe o container com os objetos
  const app = new App(container);
  await app.listen();

  // Task 22: encerramento por validade e avisos (RN-VG2, RN-VG7).
  startDailyJobs(container.vacancyMaintenanceService, config.dailyJobsIntervalMs);
}

bootstrap().catch((err) => {
  console.error("---Falha no boot---:", err);
  process.exit(1);
});
