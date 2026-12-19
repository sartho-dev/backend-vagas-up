import { AccountRole } from "../../auth/types/AccountRole";
import { Application } from "../schema/Application.schema";
import { ApplicationSituation } from "../types/ApplicationEnums";
import { TransitionApplicationOutcome } from "../types/ApplicationTypes";

export type CreateApplicationData = {
  vacancyId: string;
  studentId: string;
  // Instante do evento: a notificação da nova candidatura nasce com a
  // mesma data da candidatura.
  now: Date;
};

export type TransitionApplicationActor = {
  accountId: string;
  role: AccountRole;
};

export type TransitionApplicationData = {
  nextSituation: ApplicationSituation;
  // `undefined` preserva a observação atual; `null` limpa; string define.
  note?: string | null;
  // Escopos de posse conferidos na mesma transação da transição. O ator que
  // age (candidato ou responsável) já foi resolvido pelo service; aqui o
  // escopo impede que um id de outra vaga/candidato seja alcançado.
  studentId?: string;
  advertiserId?: string;
  vacancyId?: string;
  // `null` = sistema (cancelamento automático — RN-C6 / task 22).
  actor: TransitionApplicationActor | null;
  now: Date;
};

export type CreateApplicationOutcome =
  | {
      status: "created";
      application: Application;
      notificationIds: string[];
    }
  | { status: "vacancy_not_open" };

export interface IApplicationRepository {
  // Trava a vaga e confere de novo que ela está aberta antes de inserir:
  // sem isso, uma candidatura lida como "aberta" poderia ser gravada depois
  // do encerramento, que já cancelou as candidaturas em andamento, e ficaria
  // `em_analise` numa vaga encerrada. `vacancy_not_open` = a vaga deixou de
  // estar aberta.
  // Lança AppError 409 (RN-C5) se o par (vaga, candidato) já existir —
  // a checagem amigável do service tem janela; o UK não tem.
  create(data: CreateApplicationData): Promise<CreateApplicationOutcome>;

  // Candidaturas do próprio candidato, com vaga, anunciante e histórico.
  listByStudent(studentId: string): Promise<Application[]>;

  // Posse é filtro de banco: candidatura de outro candidato não existe
  // neste escopo (404, nunca 403).
  findOwned(id: string, studentId: string): Promise<Application | null>;

  // RF26: candidaturas de uma vaga do anunciante, já com o candidato e seu
  // perfil carregados (sem CPF/data de nascimento na saída do mapper).
  listByVacancy(vacancyId: string): Promise<Application[]>;

  findOwnedByVacancy(
    id: string,
    vacancyId: string,
  ): Promise<Application | null>;

  // RN-C5: inclui canceladas — a única candidatura por vaga vale para sempre.
  existsByVacancyAndStudent(
    vacancyId: string,
    studentId: string,
  ): Promise<boolean>;

  // RN-C6 + RN-C7 + RNF07, numa transação só: trava a candidatura, confere
  // se a transição é permitida, e ao aprovar trava a VAGA antes de contar as
  // aprovadas (senão duas aprovações simultâneas passariam do número de
  // posições). Grava a mudança e a linha do histórico juntas.
  transition(
    id: string,
    data: TransitionApplicationData,
  ): Promise<TransitionApplicationOutcome>;
}
