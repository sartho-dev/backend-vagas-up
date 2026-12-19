import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Student } from "../../student/schema/Student.schema";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { ApplicationSituation } from "../types/ApplicationEnums";
import { ApplicationHistory } from "./ApplicationHistory.schema";

// RF15–RF17: candidatura de um candidato a uma vaga.
//
// RN-C5: uma única candidatura por (vaga, candidato), MESMO depois de
// cancelada — por isso o UK é no par inteiro, não só na situação ativa.
// A checagem no service é a resposta amigável; o índice é a garantia contra
// duas requisições simultâneas.
@Entity("applications")
@Index(["vacancyId", "studentId"], { unique: true })
@Index(["studentId"])
@Index(["vacancyId", "situation"])
export class Application {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  // RESTRICT (RNF06): vaga com candidatura não é apagada, é encerrada
  // (RN-VG6), e o histórico do candidato não pode sumir junto.
  @ManyToOne(() => Vacancy, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "vacancy_id" })
  vacancy: Vacancy;

  @Column({ name: "vacancy_id", type: "uuid" })
  vacancyId: string;

  // RESTRICT (RNF06): a conta do candidato é anonimizada (RN-L2), nunca
  // apagada — e as candidaturas finalizadas permanecem no histórico do
  // anunciante (RN-L3).
  @ManyToOne(() => Student, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "student_id" })
  student: Student;

  @Column({ name: "student_id", type: "uuid" })
  studentId: string;

  // RN-C6: nasce em `em_analise`; só muda pelas transições válidas.
  // O tipo do enum é compartilhado com application_history (enumName) para
  // não existirem três tipos Postgres com os mesmos valores.
  @Column({
    name: "situation",
    type: "enum",
    enum: ApplicationSituation,
    enumName: "application_situation_enum",
    default: ApplicationSituation.UNDER_REVIEW,
  })
  situation: ApplicationSituation;

  // RF17: observação opcional do anunciante, visível ao candidato.
  @Column({ name: "note", type: "text", nullable: true })
  note: string | null;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;

  @OneToMany(() => ApplicationHistory, (history) => history.application)
  history: ApplicationHistory[];
}
