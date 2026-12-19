import { config } from "../config";
process.env.TZ = config.timezone;

import { buildContainer } from "../container";
import { AppDataSource } from "../database/data-source";

// Task 22: execução avulsa da rotina diária, para cron externo:
//   0 3 * * *  cd /app && npm run jobs:daily
async function main() {
  await AppDataSource.initialize();
  try {
    const container = buildContainer();
    const report = await container.vacancyMaintenanceService.runDaily();
    console.log("[rotina diária]", JSON.stringify(report));
    process.exitCode = report.failures > 0 ? 1 : 0;
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((error) => {
  console.error("[rotina diária] falhou", error);
  process.exit(1);
});
