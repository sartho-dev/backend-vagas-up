import { Repository } from "typeorm";
import { Course } from "../../course/schema/Course.schema";
import { Formation } from "../../formation/schema/Formation.schema";
import {
  IPublicStudentRepository,
  PublicMuralCandidateRow,
  PublicMuralFormationRow,
} from "../interfaces/IPublicStudentRepository";
import { Student } from "../schema/Student.schema";
import { PublicCourseTotal } from "../types/PublicStudentTypes";
import { ProfileVisibility } from "../types/StudentEnums";

// RF19 / RNF04: leitura do mural público.
//
// Nada aqui carrega a entidade Student: são consultas cruas com `select`
// explícito das colunas que o cartão usa. As relações 1:N (formações) são
// buscadas numa consulta própria para a página inteira, e os totais por curso
// numa agregação só — sem N+1 e sem join que multiplique linhas do cartão.
export class PublicStudentRepository implements IPublicStudentRepository {
  constructor(private students: Repository<Student>) {}

  async listPublicCards(params: {
    page: number;
    pageSize: number;
  }): Promise<{ items: PublicMuralCandidateRow[]; total: number }> {
    const base = this.students
      .createQueryBuilder("student")
      .where("student.active = true")
      .andWhere("student.visibility = :visibility", {
        visibility: ProfileVisibility.PUBLIC,
      });

    const total = await base.clone().getCount();

    const items = await base
      .clone()
      .select("student.id", "id")
      .addSelect("student.name", "name")
      .addSelect("student.photo_url", "photoUrl")
      .addSelect("student.city", "city")
      .addSelect("student.education_level", "educationLevel")
      .orderBy("student.created_at", "DESC")
      .addOrderBy("student.id", "DESC")
      .offset((params.page - 1) * params.pageSize)
      .limit(params.pageSize)
      .getRawMany<PublicMuralCandidateRow>();

    return { items, total };
  }

  async findFormationsForStudents(
    studentIds: string[],
  ): Promise<PublicMuralFormationRow[]> {
    if (studentIds.length === 0) return [];

    return await this.students.manager
      .createQueryBuilder()
      .select("formation.id", "id")
      .addSelect("formation.student_id", "studentId")
      .addSelect("formation.level", "level")
      .addSelect("course.name", "courseName")
      .addSelect("formation.institution", "institution")
      .addSelect("formation.status", "status")
      // `date` sai como string ISO para a ordenação ser lexical e estável.
      .addSelect(
        "to_char(formation.start_date, 'YYYY-MM-DD')",
        "startDate",
      )
      .from(Formation, "formation")
      // N:1 com o curso: no máximo uma linha por formação, sem produto
      // cartesiano. Cursos podem ser nulos (ensino médio, por exemplo).
      .leftJoin(Course, "course", "course.id = formation.course_id")
      .where("formation.student_id IN (:...studentIds)", { studentIds })
      .orderBy("formation.student_id", "ASC")
      .addOrderBy("formation.start_date", "DESC")
      .addOrderBy("formation.id", "ASC")
      .getRawMany<PublicMuralFormationRow>();
  }

  async listCourseTotals(): Promise<PublicCourseTotal[]> {
    const rows = await this.students.manager
      .createQueryBuilder()
      .select("course.id", "courseId")
      .addSelect("course.name", "courseName")
      // DISTINCT: duas formações no mesmo curso contam uma pessoa só. A
      // condição de `active` fica no ON para que o LEFT JOIN não derrube o
      // curso e para que desativados não entrem na contagem.
      .addSelect(
        "CAST(COUNT(DISTINCT student.id) AS int)",
        "total",
      )
      .from(Course, "course")
      .leftJoin(Formation, "formation", "formation.course_id = course.id")
      .leftJoin(
        Student,
        "student",
        "student.id = formation.student_id AND student.active = true",
      )
      .groupBy("course.id")
      .addGroupBy("course.name")
      .orderBy("lower(course.name)", "ASC")
      .addOrderBy("course.id", "ASC")
      .getRawMany<PublicCourseTotal>();

    return rows.map((row) => ({ ...row, total: Number(row.total) }));
  }
}
