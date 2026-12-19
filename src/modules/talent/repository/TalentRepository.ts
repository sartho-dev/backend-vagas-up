import { In, Repository } from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import { Formation } from "../../formation/schema/Formation.schema";
import { ProfileVisibility } from "../../student/types/StudentEnums";
import { Student } from "../../student/schema/Student.schema";
import { StudentCertification } from "../../student/schema/StudentCertification.schema";
import { StudentExperience } from "../../student/schema/StudentExperience.schema";
import { StudentLanguage } from "../../student/schema/StudentLanguage.schema";
import { StudentPhone } from "../../student/schema/StudentPhone.schema";
import { StudentSkill } from "../../student/schema/StudentSkill.schema";
import {
  advertiserContactText,
  contactLink,
} from "../../notification/NotificationMessages";
import { createNotifications } from "../../notification/repository/createNotifications";
import { NotificationType } from "../../notification/types/NotificationEnums";
import {
  CreateContactData,
  CreateContactOutcome,
  ITalentRepository,
  TalentListRelations,
  TalentProfileRelations,
} from "../interfaces/ITalentRepository";
import { Contact } from "../schema/Contact.schema";
import { SearchTalentOptions } from "../types/TalentTypes";

// RN-C9: só estes dois níveis aparecem no banco de talentos. `oculto` fica
// de fora da busca e do perfil — quem se candidatou já é visto pela task 17,
// que é outro caminho.
const VISIBLE_VISIBILITIES = [
  ProfileVisibility.VERIFIED_ONLY,
  ProfileVisibility.PUBLIC,
];

export class TalentRepository implements ITalentRepository {
  constructor(private repository: Repository<Contact>) {}

  async search(
    options: SearchTalentOptions,
  ): Promise<{ items: Student[]; total: number }> {
    const query = this.repository.manager
      .createQueryBuilder(Student, "student")
      .where("student.active = true")
      .andWhere("student.visibility IN (:...visibility)", {
        visibility: VISIBLE_VISIBILITIES,
      });

    if (options.educationLevel) {
      query.andWhere("student.education_level = :educationLevel", {
        educationLevel: options.educationLevel,
      });
    }
    if (options.city) {
      // Cidade é texto livre no cadastro: "Campo Grande" e "campo grande"
      // são a mesma, e o índice parcial usa lower(city) também.
      query.andWhere("lower(student.city) = lower(:city)", {
        city: options.city,
      });
    }
    if (options.courseId) {
      // EXISTS em vez de JOIN: um candidato com duas formações no curso não
      // pode duplicar na página nem inflar o `total`.
      query.andWhere(
        `EXISTS (
           SELECT 1 FROM "formations" formation
           WHERE formation."student_id" = student."id"
             AND formation."course_id" = :courseId
         )`,
        { courseId: options.courseId },
      );
    }
    if (options.skill) {
      query.andWhere(
        `EXISTS (
           SELECT 1 FROM "student_skills" skill
           WHERE skill."student_id" = student."id"
             AND lower(skill."name") = lower(:skill)
         )`,
        { skill: options.skill },
      );
    }
    if (options.language) {
      query.andWhere(
        `EXISTS (
           SELECT 1 FROM "student_languages" language
           WHERE language."student_id" = student."id"
             AND lower(language."name") = lower(:language)
         )`,
        { language: options.language },
      );
    }
    if (options.keyword) {
      // Mesmo motor da busca pública de vagas (task 15): aceita o que a
      // pessoa digita sem erro de sintaxe e flexiona em português. A coluna
      // gerada pesa nome > cidade > bio.
      query.andWhere(
        "student.search_vector @@ websearch_to_tsquery('portuguese', :keyword)",
        { keyword: options.keyword },
      );
      query.addSelect(
        "ts_rank(student.search_vector, websearch_to_tsquery('portuguese', :keyword))",
        "rank",
      );
      query.orderBy("rank", "DESC");
      query.addOrderBy("student.created_at", "DESC");
    } else {
      // Sem palavra-chave: mais recentes primeiro, como na busca de vagas.
      query.orderBy("student.created_at", "DESC");
    }

    // `id` desempata: ordem total para as páginas não repetirem nem pularem
    // candidato quando dois foram criados no mesmo instante.
    query.addOrderBy("student.id", "DESC");

    const [items, total] = await query
      .skip((options.page - 1) * options.limit)
      .take(options.limit)
      .getManyAndCount();

    return { items, total };
  }

  async findVisibleById(id: string): Promise<Student | null> {
    return await this.repository.manager.findOne(Student, {
      where: {
        id,
        active: true,
        visibility: In(VISIBLE_VISIBILITIES),
      },
    });
  }

  async findListRelations(
    studentIds: string[],
  ): Promise<TalentListRelations> {
    if (studentIds.length === 0) {
      return { formations: [], skills: [], languages: [] };
    }

    const manager = this.repository.manager;
    const [formations, skills, languages] = await Promise.all([
      // Único JOIN aqui é com o curso (N:1), que não multiplica linha.
      manager.find(Formation, {
        where: { studentId: In(studentIds) },
        relations: { course: true },
        order: { startDate: "DESC", id: "ASC" },
      }),
      manager.find(StudentSkill, {
        where: { studentId: In(studentIds) },
        order: { name: "ASC", id: "ASC" },
      }),
      manager.find(StudentLanguage, {
        where: { studentId: In(studentIds) },
        order: { name: "ASC", id: "ASC" },
      }),
    ]);

    return { formations, skills, languages };
  }

  async findProfileRelations(studentId: string): Promise<TalentProfileRelations> {
    const manager = this.repository.manager;
    const [list, phones, experiences, certifications] = await Promise.all([
      this.findListRelations([studentId]),
      manager.find(StudentPhone, {
        where: { studentId },
        order: { number: "ASC", id: "ASC" },
      }),
      manager.find(StudentExperience, {
        where: { studentId },
        order: { startDate: "DESC", id: "ASC" },
      }),
      manager.find(StudentCertification, {
        where: { studentId },
        order: { issuedAt: "DESC", id: "ASC" },
      }),
    ]);

    return { ...list, phones, experiences, certifications };
  }

  async createContact(data: CreateContactData): Promise<CreateContactOutcome> {
    return await this.repository.manager.transaction(async (tm) => {
      const saved = await tm.save(
        tm.create(Contact, {
          advertiserId: data.advertiserId,
          candidateId: data.candidateId,
          sentBy: data.sentBy,
          message: data.message,
        }),
      );

      // RF35: a notificação no site ("contato de anunciante") entra NESTA
      // transação, junto com o contato. O e-mail é enviado pelo service
      // somente depois que a transação confirma — e falha de e-mail não
      // desfaz nem o contato nem a notificação.
      const notifications = await createNotifications(
        tm,
        [
          {
            accountId: data.candidateId,
            accountRole: AccountRole.STUDENT,
            type: NotificationType.ADVERTISER_CONTACT,
            text: advertiserContactText(
              data.advertiserName,
              data.message,
            ),
            link: contactLink(),
          },
        ],
        data.now,
      );

      const contact =
        (await tm.findOne(Contact, { where: { id: saved.id } })) ?? saved;

      return {
        contact,
        notificationIds: notifications.map(
          (notification) => notification.id,
        ),
      };
    });
  }
}
