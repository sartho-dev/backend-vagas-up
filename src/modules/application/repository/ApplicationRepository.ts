import { Repository } from "typeorm";
import { AppError } from "../../../shared/errors/AppError";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { VacancySituation } from "../../vacancy/types/VacancyEnums";
import {
  CreateApplicationData,
  IApplicationRepository,
  TransitionApplicationData,
} from "../interfaces/IApplicationRepository";
import { Application } from "../schema/Application.schema";
import { ApplicationSituation } from "../types/ApplicationEnums";
import { TransitionApplicationOutcome } from "../types/ApplicationTypes";
import { writeApplicationTransition } from "./ApplicationTransitions";

const UNIQUE_VIOLATION = "23505";

// Único UK de `applications` é (vacancy_id, student_id): qualquer 23505 aqui
// é a RN-C5. Traduzido na mesma mensagem da checagem do service, para a
// corrida entre duas requisições não virar 500.
function rethrowDuplicateApplication(error: unknown): never {
  if ((error as { code?: string })?.code === UNIQUE_VIOLATION) {
    throw new AppError("Você já se candidatou a esta vaga", 409);
  }
  throw error;
}

// Relações que o anunciante precisa ver (RN-C8): perfil profissional e
// contato do candidato, sem CPF nem data de nascimento. O mapper do service
// só lê os campos permitidos — estes dois nem são selecionados para o DTO.
const ADVERTISER_RELATIONS = {
  vacancy: { advertiser: true },
  history: true,
  student: {
    phones: true,
    languages: true,
    experiences: true,
    skills: true,
    certifications: true,
  },
} as const;

export class ApplicationRepository implements IApplicationRepository {
  constructor(private repository: Repository<Application>) {}

  async create(data: CreateApplicationData): Promise<Application | null> {
    try {
      const savedId = await this.repository.manager.transaction(async (tm) => {
        // Mesma ordem de locks das demais operações (vaga → candidatura).
        // O encerramento da vaga trava esta mesma linha, então candidatura
        // e encerramento nunca se intercalam: ou a candidatura entra antes
        // e é cancelada pelo encerramento, ou ela vê a vaga já encerrada.
        const vacancy = await tm.findOne(Vacancy, {
          where: { id: data.vacancyId },
          lock: { mode: "pessimistic_write" },
        });

        if (!vacancy || vacancy.situation !== VacancySituation.OPEN) {
          return null;
        }

        const saved = await tm.save(
          tm.create(Application, {
            ...data,
            situation: ApplicationSituation.UNDER_REVIEW,
          }),
        );

        return saved.id;
      });

      if (savedId === null) return null;

      // Relê para trazer vaga, anunciante e histórico já carregados.
      return await this.findOwned(savedId, data.studentId);
    } catch (error) {
      rethrowDuplicateApplication(error);
    }
  }

  async listByStudent(studentId: string): Promise<Application[]> {
    return await this.repository.find({
      where: { studentId },
      relations: { vacancy: { advertiser: true }, history: true },
      // Ordem total: `id` desempata candidaturas criadas no mesmo instante.
      order: { createdAt: "DESC", id: "DESC" },
    });
  }

  async findOwned(id: string, studentId: string): Promise<Application | null> {
    return await this.repository.findOne({
      where: { id, studentId },
      relations: { vacancy: { advertiser: true }, history: true },
    });
  }

  async listByVacancy(vacancyId: string): Promise<Application[]> {
    return await this.repository.find({
      where: { vacancyId },
      relations: ADVERTISER_RELATIONS,
      order: { createdAt: "ASC", id: "ASC" },
    });
  }

  async findOwnedByVacancy(
    id: string,
    vacancyId: string,
  ): Promise<Application | null> {
    return await this.repository.findOne({
      where: { id, vacancyId },
      relations: ADVERTISER_RELATIONS,
    });
  }

  async existsByVacancyAndStudent(
    vacancyId: string,
    studentId: string,
  ): Promise<boolean> {
    return await this.repository.exists({
      where: { vacancyId, studentId },
    });
  }

  async transition(
    id: string,
    data: TransitionApplicationData,
  ): Promise<TransitionApplicationOutcome> {
    return await this.repository.manager.transaction(async (tm) => {
      // Lock order: vaga → candidatura, em TODAS as operações que tocam as
      // duas linhas (inclusive encerramento com cancelamento em lote). A
      // leitura inicial serve só para descobrir a vaga; o estado da
      // candidatura é relido depois do lock.
      const located = await tm.findOne(Application, {
        where: { id },
        select: { id: true, vacancyId: true },
      });

      if (!located) return "not_found";

      const vacancy = await tm.findOne(Vacancy, {
        where: { id: located.vacancyId },
        lock: { mode: "pessimistic_write" },
      });

      // A FK garante a vaga; o if existe só para o tipo.
      if (!vacancy) return "not_found";

      // Trava a candidatura depois da vaga: o estado lido aqui é o que
      // decide a transição, e nenhuma outra mudança pode passar entre a
      // leitura e a gravação.
      const current = await tm.findOne(Application, {
        where: { id },
        lock: { mode: "pessimistic_write" },
      });

      if (!current) return "not_found";

      // Posse fora do escopo = não existe (404 no service), não "proibida":
      // não confirmamos que aquele id é de outra pessoa/vaga.
      if (data.studentId !== undefined && current.studentId !== data.studentId) {
        return "not_found";
      }
      if (
        data.advertiserId !== undefined &&
        vacancy.advertiserId !== data.advertiserId
      ) {
        return "not_found";
      }
      if (data.vacancyId !== undefined && current.vacancyId !== data.vacancyId) {
        return "not_found";
      }

      // RN-C7: aprovar além do número de posições não pode, inclusive sob
      // concorrência. A vaga já está travada; a contagem só é feita depois
      // do lock, então a segunda transação vê a aprovação que a primeira
      // confirmou.
      if (data.nextSituation === ApplicationSituation.APPROVED) {
        const approved = await tm.count(Application, {
          where: {
            vacancyId: current.vacancyId,
            situation: ApplicationSituation.APPROVED,
          },
        });

        if (approved >= vacancy.positions) {
          return "positions_filled";
        }
      }

      // RN-C6: a máquina de estados fica no helper compartilhado; RNF07:
      // a mudança e o registro de autor/data/observação entram na MESMA
      // transação — não existe situação nova sem histórico.
      return await writeApplicationTransition(tm, current, {
        nextSituation: data.nextSituation,
        note: data.note,
        actor: data.actor,
        now: data.now,
      });
    });
  }
}
