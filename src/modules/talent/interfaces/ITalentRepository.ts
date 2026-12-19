import { Formation } from "../../formation/schema/Formation.schema";
import { Student } from "../../student/schema/Student.schema";
import { StudentCertification } from "../../student/schema/StudentCertification.schema";
import { StudentExperience } from "../../student/schema/StudentExperience.schema";
import { StudentLanguage } from "../../student/schema/StudentLanguage.schema";
import { StudentPhone } from "../../student/schema/StudentPhone.schema";
import { StudentSkill } from "../../student/schema/StudentSkill.schema";
import { Contact } from "../schema/Contact.schema";
import { SearchTalentOptions } from "../types/TalentTypes";

export type CreateContactData = {
  advertiserId: string;
  advertiserName: string;
  candidateId: string;
  sentBy: string;
  message: string;
  now: Date;
};

export type CreateContactOutcome = {
  contact: Contact;
  notificationIds: string[];
};

export type TalentListRelations = {
  formations: Formation[];
  skills: StudentSkill[];
  languages: StudentLanguage[];
};

export type TalentProfileRelations = TalentListRelations & {
  phones: StudentPhone[];
  experiences: StudentExperience[];
  certifications: StudentCertification[];
};

export interface ITalentRepository {
  // RF27 / RN-C9: só candidatos ativos e com visibilidade `so_verificados`
  // ou `publico`. Paginado, sem joins 1:N (sem produto cartesiano).
  search(
    options: SearchTalentOptions,
  ): Promise<{ items: Student[]; total: number }>;

  // RF27 / RN-C9: perfil de candidato visível no banco. Oculto ou inativo
  // simplesmente não existe neste escopo (404 no service).
  findVisibleById(id: string): Promise<Student | null>;

  // Relações carregadas em consultas próprias, em lote para a página inteira
  // — nunca uma consulta por candidato (sem N+1) nem joins de várias
  // relações 1:N na mesma consulta (sem produto cartesiano).
  findListRelations(studentIds: string[]): Promise<TalentListRelations>;
  findProfileRelations(studentId: string): Promise<TalentProfileRelations>;

  // RF27: grava o contato numa transação. É o ponto onde a notificação no
  // site (task 21) entra junto; o e-mail sai no service, depois do commit.
  createContact(data: CreateContactData): Promise<CreateContactOutcome>;
}
