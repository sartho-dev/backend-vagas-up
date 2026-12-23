// routes/index.ts
import { accountRoutes } from "./modules/public/account";
import { Router } from "express";
import { studentRoutes } from "./modules/student/studentRoutes";
import { authRoutes } from "./modules/auth/authRoutes";
import { adminRoutes } from "./modules/admin/adminRoutes";
import { courseRoutes } from "./modules/course/courseRoutes";
import { advertiserRoutes } from "./modules/advertiser/advertiserRoutes";
import { publicVacancyRoutes } from "./modules/vacancy/publicVacancyRoutes";
import { vacancyRoutes } from "./modules/vacancy/vacancyRoutes";
import { talentRoutes } from "./modules/talent/talentRoutes";
import { publicStudentRoutes } from "./modules/student/publicStudentRoutes";
import { reportRoutes } from "./modules/report/reportRoutes";
import { boostWebhookRoutes } from "./modules/boost/boostRoutes";
import { notificationRoutes } from "./modules/notification/notificationRoutes";
import { infoRoutes } from "./modules/info/infoRoutes";
import { publicSponsorshipRoutes } from "./modules/sponsorship/sponsorshipRoutes";
import { sharePageRoutes } from "./modules/share/shareRoutes";
import { Container } from "./shared/container";

export default function routesMain(container: Container): Router {
  const router = Router();

  router.use("/api/v1", accountRoutes(container));
  router.use("/api/v1/students", studentRoutes(container));
  router.use("/api/v1/auth", authRoutes(container));
  router.use("/api/v1/advertisers", advertiserRoutes(container));
  // RF14: a busca pública vem ANTES das rotas autenticadas de vaga, e num
  // prefixo próprio. Pendurá-la em `/api/v1/vacancies` a colocaria sob o
  // `authorize(RESPONSIBLE)` daquele router e ela deixaria de ser pública.
  router.use("/api/v1/public/vacancies", publicVacancyRoutes(container));
  router.use("/api/v1/vacancies", vacancyRoutes(container));
  router.use("/api/v1/talent", talentRoutes(container));
  // RF19: o mural público fica fora de `/api/v1/students`, cujo sub-router
  // `/me` aplica `authenticate` e `authorize(STUDENT)`.
  router.use("/api/v1/public/students", publicStudentRoutes(container));
  // RF36 / RF40: Central de Segurança e "Anuncie aqui", sem login.
  router.use("/api/v1/public/sponsorships", publicSponsorshipRoutes(container));
  router.use("/api/v1/public", infoRoutes(container));
  // RF42: página com Open Graph para o cartão de prévia. Fora de /api: é o
  // link que circula no WhatsApp e no Instagram.
  router.use("/compartilhar/vagas", sharePageRoutes(container));
  // RF31: denúncia de vaga por qualquer usuário logado (candidato ou
  // responsável). O router fica fora de `/vacancies`, exclusivo do
  // responsável.
  router.use("/api/v1/reports", reportRoutes(container));
  // Acelerar vaga: confirmação do PIX pelo Abacate Pay (sem login, com assinatura).
  router.use("/api/v1/webhooks", boostWebhookRoutes(container));
  // RF35: o sino do usuário logado (candidato ou responsável).
  router.use("/api/v1/notifications", notificationRoutes(container));
  router.use("/api/v1/courses", courseRoutes(container));
  router.use("/api/v1/admin", adminRoutes(container));

  return router;
}
