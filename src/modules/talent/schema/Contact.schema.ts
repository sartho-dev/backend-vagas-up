import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Advertiser } from "../../advertiser/schema/Advertiser.schema";
import { Responsible } from "../../advertiser/schema/Responsible.schema";
import { Student } from "../../student/schema/Student.schema";

// RF27: mensagem de interesse enviada por um responsável de anunciante
// verificado a um candidato do banco de talentos. É o registro que sustenta
// o contato (e a notificação/e-mail da task 21).
//
// Todas as FKs são RESTRICT (RNF06): anunciante, responsável e candidato são
// desativados/anonimizados, nunca apagados de verdade — apagar um deles não
// pode levar o contato embora (RN-L3 mantém contatos sem identificação).
@Entity("contacts")
@Index(["advertiserId"])
@Index(["candidateId"])
@Index(["sentBy"])
export class Contact {
  // RNF09: toda PK é UUID gerado pelo sistema.
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @ManyToOne(() => Advertiser, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "advertiser_id" })
  advertiser: Advertiser;

  @Column({ name: "advertiser_id", type: "uuid" })
  advertiserId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "candidate_id" })
  candidate: Student;

  @Column({ name: "candidate_id", type: "uuid" })
  candidateId: string;

  // RNF07: qual responsável enviou a mensagem (o anunciante pode ter vários).
  @ManyToOne(() => Responsible, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "sent_by" })
  sentByResponsible: Responsible;

  @Column({ name: "sent_by", type: "uuid" })
  sentBy: string;

  @Column({ name: "message", type: "text" })
  message: string;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;
}
