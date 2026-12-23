import { StudentController } from "../../modules/student/controller/StudentController";
import { StudentRepository } from "../../modules/student/repository/StudentRepository";
import { StudentService } from "../../modules/student/service/StudentService";
import { PublicStudentRepository } from "../../modules/student/repository/PublicStudentRepository";
import { PublicStudentService } from "../../modules/student/service/PublicStudentService";
import { PublicStudentController } from "../../modules/student/controller/PublicStudentController";
import { AppDataSource } from "../database/data-source";
import { Student } from "../../modules/student/schema/Student.schema";
import { Admin } from "../../modules/admin/schema/Admin.schema";
import { AdminRepository } from "../../modules/admin/repository/AdminRepository";
import { AdminService } from "../../modules/admin/service/AdminService";
import { AdminController } from "../../modules/admin/controller/AdminController";
import { AuthService } from "../../modules/auth/service/AuthService";
import { StudentAuthProvider } from "../../modules/auth/providers/StudentAuthProvider";
import { AdminAuthProvider } from "../../modules/admin/providers/AdminAuthProvider";
import { SessionRepository } from "../../modules/auth/repository/SessionRepository";
import { Session } from "../../modules/auth/schema/Session.schema";
import { AuthController } from "../../modules/auth/controller/AuthController";
import { makeAuthenticate } from "../../modules/auth/middleware/authenticate";
import { AccountRole } from "../../modules/auth/types/AccountRole";
import { SingleUseToken } from "../../modules/auth/schema/SingleUseToken.schema";
import { SingleUseTokenRepository } from "../../modules/auth/repository/SingleUseTokenRepository";
import { SingleUseTokenService } from "../../modules/auth/service/SingleUseTokenService";
import { AccountRecoveryService } from "../../modules/auth/service/AccountRecoveryService";
import { RecoveryController } from "../../modules/auth/controller/RecoveryController";
import {
  ConsoleEmailSender,
  IEmailSender,
  SmtpEmailSender,
} from "../services/EmailSender";
import { config } from "../config";
import { Course } from "../../modules/course/schema/Course.schema";
import { CourseRepository } from "../../modules/course/repository/CourseRepository";
import { CourseService } from "../../modules/course/service/CourseService";
import { CourseController } from "../../modules/course/controller/CourseController";
import { Formation } from "../../modules/formation/schema/Formation.schema";
import { FormationRepository } from "../../modules/formation/repository/FormationRepository";
import { FormationService } from "../../modules/formation/service/FormationService";
import { FormationController } from "../../modules/formation/controller/FormationController";
import { Advertiser } from "../../modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "../../modules/advertiser/schema/Responsible.schema";
import { AdvertiserRepository } from "../../modules/advertiser/repository/AdvertiserRepository";
import { ResponsibleRepository } from "../../modules/advertiser/repository/ResponsibleRepository";
import { ResponsibleAuthProvider } from "../../modules/advertiser/providers/ResponsibleAuthProvider";
import { AdvertiserService } from "../../modules/advertiser/service/AdvertiserService";
import { AdvertiserController } from "../../modules/advertiser/controller/AdvertiserController";
import { AdvertiserVerificationService } from "../../modules/advertiser/service/AdvertiserVerificationService";
import { AdvertiserVerificationController } from "../../modules/advertiser/controller/AdvertiserVerificationController";
import { Setting } from "../../modules/pricing/schema/Setting.schema";
import { SettingRepository } from "../../modules/pricing/repository/SettingRepository";
import { SettingService } from "../../modules/pricing/service/SettingService";
import { PricingController } from "../../modules/pricing/controller/PricingController";
import { Vacancy } from "../../modules/vacancy/schema/Vacancy.schema";
import { VacancyRepository } from "../../modules/vacancy/repository/VacancyRepository";
import { VacancyService } from "../../modules/vacancy/service/VacancyService";
import { VacancyController } from "../../modules/vacancy/controller/VacancyController";
import { PublicVacancyService } from "../../modules/vacancy/service/PublicVacancyService";
import { PublicVacancyController } from "../../modules/vacancy/controller/PublicVacancyController";
import { EmailRegistry, IEmailLookup } from "../services/EmailRegistry";
import { HttpCnpjLookup } from "../services/HttpCnpjLookup";
import {
  BcryptPasswordHasher,
  IPasswordHasher,
} from "../services/PasswordHasher";
import { ICnpjLookup, UnavailableCnpjLookup } from "../services/CnpjLookup";
import { Application } from "../../modules/application/schema/Application.schema";
import { ApplicationRepository } from "../../modules/application/repository/ApplicationRepository";
import { ApplicationService } from "../../modules/application/service/ApplicationService";
import { ApplicationController } from "../../modules/application/controller/ApplicationController";
import { Contact } from "../../modules/talent/schema/Contact.schema";
import { TalentRepository } from "../../modules/talent/repository/TalentRepository";
import { TalentService } from "../../modules/talent/service/TalentService";
import { TalentController } from "../../modules/talent/controller/TalentController";
import { Report } from "../../modules/report/schema/Report.schema";
import { ReportRepository } from "../../modules/report/repository/ReportRepository";
import { ReportService } from "../../modules/report/service/ReportService";
import { Notification } from "../../modules/notification/schema/Notification.schema";
import { NotificationRepository } from "../../modules/notification/repository/NotificationRepository";
import { NotificationService } from "../../modules/notification/service/NotificationService";
import { NotificationController } from "../../modules/notification/controller/NotificationController";
import { NotificationEmailDispatcher } from "../../modules/notification/service/NotificationEmailDispatcher";
import { VacancyMaintenanceRepository } from "../../modules/vacancy/maintenance/VacancyMaintenanceRepository";
import { VacancyMaintenanceService } from "../../modules/vacancy/maintenance/VacancyMaintenanceService";
import { InfoService } from "../../modules/info/service/InfoService";
import { InfoController } from "../../modules/info/controller/InfoController";
import { Sponsorship } from "../../modules/sponsorship/schema/Sponsorship.schema";
import { SponsorshipRepository } from "../../modules/sponsorship/repository/SponsorshipRepository";
import { SponsorshipService } from "../../modules/sponsorship/service/SponsorshipService";
import { SponsorshipController } from "../../modules/sponsorship/controller/SponsorshipController";
import { AccessOriginRepository } from "../../modules/origin/repository/AccessOriginRepository";
import { AccessOriginService } from "../../modules/origin/service/AccessOriginService";
import { AccessOriginController } from "../../modules/origin/controller/AccessOriginController";
import { ShareService } from "../../modules/share/service/ShareService";
import { ShareController } from "../../modules/share/controller/ShareController";
import { IPixGateway, UnavailablePixGateway } from "../../modules/boost/gateway/PixGateway";
import { AbacatePayGateway } from "../../modules/boost/gateway/AbacatePayGateway";
import { BoostRepository } from "../../modules/boost/service/BoostRepository";
import { BoostService } from "../../modules/boost/service/BoostService";
import { BoostController } from "../../modules/boost/controller/BoostController";
import { ReportController } from "../../modules/report/controller/ReportController";

export type ContainerOptions = {
  passwordHasher?: IPasswordHasher;
  // Os testes injetam o TestEmailSender; sem SMTP configurado, cai no
  // ConsoleEmailSender para a aplicação subir numa máquina nova.
  emailSender?: IEmailSender;
  // Os testes injetam um fake aqui — bater na Receita a cada teste é lento
  // e não determinístico.
  cnpjLookup?: ICnpjLookup;
  // Acelerar vaga: os testes injetam um gateway de PIX falso e o segredo do
  // webhook, sem falar com o Abacate Pay.
  pixGateway?: IPixGateway;
  abacatePayWebhookSecret?: string;
};

export type Container = ReturnType<typeof buildContainer>;

export function buildContainer(options: ContainerOptions = {}) {
  const hasher = options.passwordHasher ?? new BcryptPasswordHasher();

  const emailSender =
    options.emailSender ??
    (config.mail.host && config.mail.user
      ? new SmtpEmailSender()
      : new ConsoleEmailSender());

  // Task 21 (RF35): os módulos gravam a notificação na transação da ação e
  // entregam os ids a este despachante, que manda o e-mail depois do commit.
  const notificationDispatcher = new NotificationEmailDispatcher(
    AppDataSource,
    emailSender,
  );
  // Task 26 (RF43): contagem agregada por origem.
  const accessOriginService = new AccessOriginService(
    new AccessOriginRepository(AppDataSource),
    config.timezone,
  );

  const notificationController = new NotificationController(
    new NotificationService(
      new NotificationRepository(AppDataSource.getRepository(Notification)),
    ),
  );

  const cnpjLookup =
    options.cnpjLookup ??
    (config.cnpjLookup.baseUrl
      ? new HttpCnpjLookup(
          config.cnpjLookup.baseUrl,
          config.cnpjLookup.timeoutMs,
        )
      : new UnavailableCnpjLookup());

  const singleUseTokens = new SingleUseTokenService(
    new SingleUseTokenRepository(AppDataSource.getRepository(SingleUseToken)),
  );

  const studentRepository = new StudentRepository(
    AppDataSource.getRepository(Student),
  );
  const adminRepository = new AdminRepository(
    AppDataSource.getRepository(Admin),
  );
  const advertiserRepository = new AdvertiserRepository(
    AppDataSource.getRepository(Advertiser),
  );
  const responsibleRepository = new ResponsibleRepository(
    AppDataSource.getRepository(Responsible),
  );

  // RN06: one email, one account, across every kind of account.
  const emailRegistry = new EmailRegistry(
    new Map<AccountRole, IEmailLookup>([
      [AccountRole.STUDENT, studentRepository],
      [AccountRole.ADMIN, adminRepository],
      [AccountRole.RESPONSIBLE, responsibleRepository],
    ]),
  );

  const authService = new AuthService(
    [
      new StudentAuthProvider(studentRepository),
      new AdminAuthProvider(adminRepository),
      new ResponsibleAuthProvider(responsibleRepository),
    ],
    new SessionRepository(AppDataSource.getRepository(Session)),
    hasher,
  );
  const recoveryService = new AccountRecoveryService(
    [
      new StudentAuthProvider(studentRepository),
      new AdminAuthProvider(adminRepository),
      new ResponsibleAuthProvider(responsibleRepository),
    ],
    singleUseTokens,
    emailRegistry,
    emailSender,
    hasher,
    authService,
  );
  const recoveryController = new RecoveryController(recoveryService);

  const courseController = new CourseController(
    new CourseService(
      new CourseRepository(AppDataSource.getRepository(Course)),
    ),
  );

  const formationRepository = new FormationRepository(
    AppDataSource.getRepository(Formation),
  );
  const formationController = new FormationController(
    new FormationService(formationRepository),
  );

  // Task 11: verificação compartilhada pelos dois atores. O service é o
  // mesmo; quem separa responsável de admin são os controllers e as rotas.
  const advertiserVerificationService = new AdvertiserVerificationService(
    advertiserRepository,
    responsibleRepository,
    cnpjLookup,
    notificationDispatcher,
  );

  const advertiserController = new AdvertiserController(
    new AdvertiserService(
      advertiserRepository,
      emailRegistry,
      hasher,
      singleUseTokens,
      emailSender,
      responsibleRepository,
    ),
    // Segunda dependência: RF21 (POST /me/verification).
    advertiserVerificationService,
  );

  const advertiserVerificationController = new AdvertiserVerificationController(
    advertiserVerificationService,
  );

  // Configurações do admin (inclui o preço por dia para acelerar vaga).
  const settingService = new SettingService(
    new SettingRepository(AppDataSource.getRepository(Setting)),
  );
  const pricingController = new PricingController(settingService);

  // Toda vaga é publicada de graça (23/12/2026). A única cobrança é acelerar
  // a vaga, pelo Abacate Pay.
  const vacancyRepository = new VacancyRepository(
    AppDataSource.getRepository(Vacancy),
  );

  const vacancyController = new VacancyController(
    new VacancyService(
      vacancyRepository,
      advertiserRepository,
      responsibleRepository,
      notificationDispatcher,
    ),
  );

  // Acelerar vaga: PIX do Abacate Pay. Sem chave, a API sobe e a rota de
  // acelerar responde 503. Os testes injetam um gateway falso.
  const pixGateway =
    options.pixGateway ??
    (config.abacatePay.apiKey
      ? new AbacatePayGateway(config.abacatePay.apiKey, config.abacatePay.baseUrl)
      : new UnavailablePixGateway());
  const boostService = new BoostService(
    new BoostRepository(AppDataSource),
    vacancyRepository,
    responsibleRepository,
    settingService,
    pixGateway,
    notificationDispatcher,
  );
  const boostController = new BoostController(
    boostService,
    options.abacatePayWebhookSecret ?? config.abacatePay.webhookSecret,
  );

  // Task 15: a busca e a página pública (RF14, RF42). Service separado do
  // VacancyService de propósito: aquele é o fluxo do anunciante sobre as
  // vagas dele, este não tem identidade nenhuma.
  // Task 26 (RF42): página de compartilhamento e arte da vaga.
  const shareService = new ShareService(vacancyRepository, advertiserRepository, {
    appBaseUrl: config.appBaseUrl,
    shareBaseUrl: config.shareBaseUrl,
    ogImageUrl: config.ogImageUrl,
  });
  const shareController = new ShareController(shareService);

  const publicVacancyController = new PublicVacancyController(
    new PublicVacancyService(vacancyRepository, accessOriginService, (slug) =>
      shareService.shareUrl(slug),
    ),
  );

  // Task 19: mural público de candidatos (RF19). Service/repositório
  // separados do StudentService: este não tem identidade nem sessão, e o
  // repositório só lê colunas resumidas.
  const publicStudentController = new PublicStudentController(
    new PublicStudentService(
      new PublicStudentRepository(AppDataSource.getRepository(Student)),
    ),
  );

  // Task 16/17: candidaturas. O mesmo service atende candidato (RF15–RF17) e
  // anunciante (RF26), com escopos de posse diferentes.
  const applicationController = new ApplicationController(
    new ApplicationService(
      new ApplicationRepository(AppDataSource.getRepository(Application)),
      vacancyRepository,
      studentRepository,
      formationRepository,
      responsibleRepository,
      notificationDispatcher,
      accessOriginService,
    ),
  );

  // Task 18: banco de talentos e contato. A verificação do anunciante é
  // conferida no service (RN-V5), não no `authorize` (que só distingue o
  // perfil do responsável).
  const talentController = new TalentController(
    new TalentService(
      new TalentRepository(AppDataSource.getRepository(Contact)),
      responsibleRepository,
      advertiserRepository,
      notificationDispatcher,
    ),
  );

  // Task 20: denúncias (RF31). O service só precisa do repositório de
  // responsáveis para descobrir o anunciante de quem denuncia (e barrar
  // denúncia da própria empresa); candidato não tem vínculo a resolver.
  const reportController = new ReportController(
    new ReportService(
      new ReportRepository(AppDataSource.getRepository(Report)),
      responsibleRepository,
      notificationDispatcher,
    ),
  );

  // Task 22: rotina diária (RN-VG2, RN-VG7). Exposta no container para o
  // agendador do main.ts e para o script `npm run jobs:daily`.
  const vacancyMaintenanceService = new VacancyMaintenanceService(
    new VacancyMaintenanceRepository(AppDataSource, config.timezone),
    notificationDispatcher,
  );

  // Task 24: Central de Segurança e "Anuncie aqui" (RF36, RF40).
  const infoController = new InfoController(new InfoService(settingService));

  // Task 25: patrocínios (RF38).
  const sponsorshipController = new SponsorshipController(
    new SponsorshipService(
      new SponsorshipRepository(AppDataSource.getRepository(Sponsorship)),
      config.timezone,
    ),
  );

  const authController = new AuthController(authService);
  const authenticate = makeAuthenticate(authService);

  const studentService = new StudentService(
    studentRepository,
    emailRegistry,
    hasher,
    authService,
  );
  const studentController = new StudentController(studentService);

  // The admin module ends sessions when it deactivates an admin or changes a
  // password (RN20 / RN21), hence the AuthService.
  const adminService = new AdminService(
    adminRepository,
    emailRegistry,
    authService,
    hasher,
    studentRepository,
  );
  const adminController = new AdminController(adminService);

  return {
    emailSender,
    singleUseTokens,
    studentController,
    authController,
    recoveryController,
    courseController,
    formationController,
    advertiserController,
    advertiserVerificationController,
    adminController,
    pricingController,
    publicVacancyController,
    publicStudentController,
    vacancyController,
    applicationController,
    talentController,
    reportController,
    notificationController,
    vacancyMaintenanceService,
    infoController,
    sponsorshipController,
    shareController,
    boostController,
    boostService,
    accessOriginController: new AccessOriginController(accessOriginService),
    settingService,
    authenticate,
  };
}
