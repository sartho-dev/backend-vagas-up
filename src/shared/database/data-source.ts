import { Mobile1798000000000 } from "./migrations/1798000000000-Mobile";
import "reflect-metadata";
import { DataSource } from "typeorm";
import path from "path";
import { config } from "../config";

import { Admin } from "../../modules/admin/schema/Admin.schema";
import { Course } from "../../modules/course/schema/Course.schema";
import { Formation } from "../../modules/formation/schema/Formation.schema";
import { Advertiser } from "../../modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "../../modules/advertiser/schema/Responsible.schema";
import { Session } from "../../modules/auth/schema/Session.schema";
import { SingleUseToken } from "../../modules/auth/schema/SingleUseToken.schema";
import { Student } from "../../modules/student/schema/Student.schema";
import { StudentCertification } from "../../modules/student/schema/StudentCertification.schema";
import { StudentExperience } from "../../modules/student/schema/StudentExperience.schema";
import { StudentLanguage } from "../../modules/student/schema/StudentLanguage.schema";
import { StudentPhone } from "../../modules/student/schema/StudentPhone.schema";
import { StudentSkill } from "../../modules/student/schema/StudentSkill.schema";
import { VacancyPrice } from "../../modules/pricing/schema/VacancyPrice.schema";
import { Setting } from "../../modules/pricing/schema/Setting.schema";
import { Payment } from "../../modules/payment/schema/Payment.schema";
import { Vacancy } from "../../modules/vacancy/schema/Vacancy.schema";
import { Application } from "../../modules/application/schema/Application.schema";
import { ApplicationHistory } from "../../modules/application/schema/ApplicationHistory.schema";
import { Contact } from "../../modules/talent/schema/Contact.schema";
import { Report } from "../../modules/report/schema/Report.schema";
import { Notification } from "../../modules/notification/schema/Notification.schema";
import { Sponsorship } from "../../modules/sponsorship/schema/Sponsorship.schema";
import { AccessOriginStat } from "../../modules/origin/schema/AccessOriginStat.schema";

import { Init1790906306331 } from "./migrations/1790906306331-Init";
import { Init1790966781806 } from "./migrations/1790966781806-Init";
import { Init1790969876891 } from "./migrations/1790969876891-Init";
import { Init1791845311089 } from "./migrations/1791845311089-Init";
import { LoginAttempts1792085200837 } from "./migrations/1792085200837-LoginAttempts";
import { CandidateProfileV491792257488337 } from "./migrations/1792257488337-CandidateProfileV49";
import { SingleUseTokens1792270518043 } from "./migrations/1792270518043-SingleUseTokens";
import { Courses1792413012797 } from "./migrations/1792413012797-Courses";
import { Formations1792413953262 } from "./migrations/1792413953262-Formations";
import { Advertisers1792415961678 } from "./migrations/1792415961678-Advertisers";
import { AdvertiserVerification1792536962495 } from "./migrations/1792536962495-AdvertiserVerification";
import { VacancyPricesAndSettings1792548594503 } from "./migrations/1792548594503-VacancyPricesAndSettings";
import { Vacancies1792590388776 } from "./migrations/1792590388776-Vacancies";
import { Payments1792606603699 } from "./migrations/1792606603699-Payments";
import { PublicVacancySearch1793222775430 } from "./migrations/1793222775430-PublicVacancySearch";
import { Applications1797605164016 } from "./migrations/1797605164016-Applications";
import { TalentBankSearch1797611100000 } from "./migrations/1797611100000-TalentBankSearch";
import { Contacts1797611200000 } from "./migrations/1797611200000-Contacts";
import { PublicMuralIndexes1797625500000 } from "./migrations/1797625500000-PublicMuralIndexes";
import { Reports1797625600000 } from "./migrations/1797625600000-Reports";
import { Notifications1797630000000 } from "./migrations/1797630000000-Notifications";
import { VacancyExpiryWarnings1797640000000 } from "./migrations/1797640000000-VacancyExpiryWarnings";
import { Sponsorships1797650000000 } from "./migrations/1797650000000-Sponsorships";
import { AccessOriginStats1797660000000 } from "./migrations/1797660000000-AccessOriginStats";
import { SponsorshipsUpdatedBy1797670000000 } from "./migrations/1797670000000-SponsorshipsUpdatedBy";
import { VacancyBoosts1798200000000 } from "./migrations/1798200000000-VacancyBoosts";
import { BoostPackages1798300000000 } from "./migrations/1798300000000-BoostPackages";
import { VacancyBoost } from "../../modules/boost/schema/VacancyBoost.schema";

// Define a pasta base dependendo do ambiente
const baseDir = path.join(__dirname, "../../");

export const AppDataSource = new DataSource({
  type: "postgres",
  host: config.db.host,
  port: config.db.port,
  username: config.db.username,
  password: config.db.password,
  database: config.db.database,
  synchronize: false,
  logging: false,
  // Usa o path.join para garantir que ele ache os arquivos, não importa a subpasta
  entities: [
    Admin,
    Application,
    ApplicationHistory,
    Contact,
    Course,
    Formation,
    Advertiser,
    Payment,
    Report,
    Notification,
    Sponsorship,
    VacancyBoost,
    AccessOriginStat,
    Responsible,
    Session,
    Setting,
    SingleUseToken,
    Student,
    StudentCertification,
    StudentExperience,
    StudentLanguage,
    StudentPhone,
    StudentSkill,
    Vacancy,
    VacancyPrice,
  ],
  // Importadas estaticamente, nao por glob: sob o Vitest o TypeORM faria
  // require() nos .ts e o Node nao os parseia. A ordem e por timestamp.
  // Os testes criam o schema rodando estas migrations (test/setup/global-setup.ts).
  migrations: [
    Init1790906306331,
    Init1790966781806,
    Init1790969876891,
    Init1791845311089,
    LoginAttempts1792085200837,
    CandidateProfileV491792257488337,
    SingleUseTokens1792270518043,
    Courses1792413012797,
    Formations1792413953262,
    Advertisers1792415961678,
    AdvertiserVerification1792536962495,
    VacancyPricesAndSettings1792548594503,
    Vacancies1792590388776,
    Payments1792606603699,
    PublicVacancySearch1793222775430,
    Applications1797605164016,
    TalentBankSearch1797611100000,
    Contacts1797611200000,
    PublicMuralIndexes1797625500000,
    Reports1797625600000,
    Notifications1797630000000,
    VacancyExpiryWarnings1797640000000,
    Sponsorships1797650000000,
    AccessOriginStats1797660000000,
    SponsorshipsUpdatedBy1797670000000,
    VacancyBoosts1798200000000,
    BoostPackages1798300000000,
    Mobile1798000000000,
  ],

  // Isso força o SSL necessário para o Google Cloud SQL
  ssl: false,
});
