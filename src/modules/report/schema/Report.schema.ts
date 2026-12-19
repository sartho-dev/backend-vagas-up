import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Admin } from "../../admin/schema/Admin.schema";
import { AccountRole } from "../../auth/types/AccountRole";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { ReportReason, ReportSituation } from "../types/ReportEnums";

// RF31 / RN-V7 / RN-V8: denúncia de uma vaga por um usuário logado.
//
// O denunciante é POLIMÓRFICO (candidato ou responsável), sem FK, pela
// decisão D1 — não há tabela única de usuários, como em `sessions` e
// `application_history`. O UK (vacancy_id, reporter_id) é a garantia de
// que cada usuário denuncia uma vaga uma única vez, mesmo sob corrida.
@Entity("reports")
@Index(["vacancyId", "reporterId"], { unique: true })
@Index(["vacancyId", "situation"])
@Index(["situation", "createdAt", "id"])
export class Report {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  // RESTRICT (RNF06): a vaga é encerrada, nunca apagada, e a denúncia é
  // histórico da decisão do administrador.
  @ManyToOne(() => Vacancy, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "vacancy_id" })
  vacancy: Vacancy;

  @Column({ name: "vacancy_id", type: "uuid" })
  vacancyId: string;

  // Polimórfico: id da conta (student/responsible) sem FK, pela decisão D1.
  @Column({ name: "reporter_id", type: "uuid" })
  reporterId: string;

  @Column({
    name: "reporter_role",
    type: "enum",
    enum: AccountRole,
    enumName: "report_reporter_role_enum",
  })
  reporterRole: AccountRole;

  @Column({
    name: "reason",
    type: "enum",
    enum: ReportReason,
    enumName: "report_reason_enum",
  })
  reason: ReportReason;

  @Column({ name: "description", type: "text", nullable: true })
  description: string | null;

  @Column({
    name: "situation",
    type: "enum",
    enum: ReportSituation,
    enumName: "report_situation_enum",
    default: ReportSituation.OPEN,
  })
  situation: ReportSituation;

  // RNF07: quem julgou, quando, e a situação resultante. RESTRICT porque
  // admin é desativado, nunca apagado (RF34).
  @ManyToOne(() => Admin, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn({ name: "resolved_by" })
  resolvedByAdmin: Admin | null;

  @Column({ name: "resolved_by", type: "uuid", nullable: true })
  resolvedBy: string | null;

  @Column({ name: "resolved_at", type: "timestamptz", nullable: true })
  resolvedAt: Date | null;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;
}
