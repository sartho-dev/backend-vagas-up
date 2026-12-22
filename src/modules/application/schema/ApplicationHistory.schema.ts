import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import { Application } from "./Application.schema";
import { ApplicationSituation } from "../types/ApplicationEnums";

// RNF07: toda MUDANÇA de situação da candidatura fica registrada com autor e
// data. A criação não gera linha aqui porque ainda não houve mudança — e
// `previous_situation` é NOT NULL no modelo do SRS; o estado inicial e o
// instante em que o candidato se candidatou moram na própria `applications`
// (`situation = em_analise`, `created_at`).
//
// `changed_by` / `changed_by_role` são polimórficos (candidato ou
// responsável), sem FK, pela mesma decisão D1 de `sessions.account_id`: não
// há tabela única de usuários. O CHECK na migration garante que os dois
// estão preenchidos juntos, ou ambos nulos (sistema).
@Entity("application_history")
@Index(["applicationId"])
export class ApplicationHistory {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  // RESTRICT (RNF06): histórico é trilha de auditoria; se um dia houvesse
  // exclusão de candidatura, o banco a impediria em vez de apagar o rastro.
  @ManyToOne(() => Application, (application) => application.history, {
    nullable: false,
    onDelete: "RESTRICT",
  })
  @JoinColumn({ name: "application_id" })
  application: Application;

  @Column({ name: "application_id", type: "uuid" })
  applicationId: string;

  @Column({
    name: "previous_situation",
    type: "enum",
    enum: ApplicationSituation,
    enumName: "application_situation_enum",
  })
  previousSituation: ApplicationSituation;

  @Column({
    name: "new_situation",
    type: "enum",
    enum: ApplicationSituation,
    enumName: "application_situation_enum",
  })
  newSituation: ApplicationSituation;

  // Nulos juntos = sistema (cancelamento automático, task 22).
  @Column({ name: "changed_by", type: "uuid", nullable: true })
  changedBy: string | null;

  @Column({
    name: "changed_by_role",
    type: "enum",
    enum: AccountRole,
    enumName: "application_history_changed_by_role_enum",
    nullable: true,
  })
  changedByRole: AccountRole | null;

  // Observação daquela mudança, visível ao candidato (RF17).
  @Column({ name: "note", type: "text", nullable: true })
  note: string | null;

  @Column({ name: "changed_at", type: "timestamptz", default: () => "now()" })
  changedAt: Date;
}
