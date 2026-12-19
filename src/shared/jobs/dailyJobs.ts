import { VacancyMaintenanceService } from "../../modules/vacancy/maintenance/VacancyMaintenanceService";

// Task 22: agenda a rotina dentro do processo da API. A rotina é idempotente,
// então rodar de hora em hora (o padrão) só antecipa o encerramento das
// vencidas — "60 dias e 1 min é encerrada na execução seguinte". Em produção
// com mais de uma instância, desligue aqui (intervalo 0) e use o cron com
// `npm run jobs:daily`; rodar em duas instâncias também é seguro, só é
// trabalho repetido.
export function startDailyJobs(
  maintenance: VacancyMaintenanceService,
  intervalMs: number,
): () => void {
  if (intervalMs <= 0) return () => undefined;

  let running = false;

  const tick = async () => {
    // Uma execução lenta não se sobrepõe à próxima no mesmo processo.
    if (running) return;
    running = true;
    try {
      const report = await maintenance.runDaily();
      console.log("[rotina diária]", JSON.stringify(report));
    } catch (error) {
      console.error("[rotina diária] falhou", error);
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();

  return () => clearInterval(timer);
}
