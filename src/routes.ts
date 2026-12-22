// routes/index.ts
import { hiringRoutes } from "./modules/public/hiring";
import { publicRoutes } from "./modules/public/publicRoutes";
import { Router } from "express";
import { studentRoutes } from "./modules/student/studentRoutes";
import { authRoutes } from "./modules/auth/authRoutes";
import { adminRoutes } from "./modules/admin/adminRoutes";
import { courseRoutes } from "./modules/course/courseRoutes";
import { advertiserRoutes } from "./modules/advertiser/advertiserRoutes";
import { vacancyRoutes } from "./modules/vacancy/vacancyRoutes";
import { Container } from "./shared/container";

export default function routesMain(container: Container): Router {
  const router = Router();

  router.use("/api/v1", publicRoutes(container));
  router.use("/api/v1", hiringRoutes(container));
  router.use("/api/v1/students", studentRoutes(container));
  router.use("/api/v1/auth", authRoutes(container));
  router.use("/api/v1/advertisers", advertiserRoutes(container));
  router.use("/api/v1/vacancies", vacancyRoutes(container));
  router.use("/api/v1/courses", courseRoutes(container));
  router.use("/api/v1/admin", adminRoutes(container));

  return router;
}
