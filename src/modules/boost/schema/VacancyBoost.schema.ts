import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Responsible } from "../../advertiser/schema/Responsible.schema";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { BoostSituation } from "../types/BoostEnums";

// Pedido de destaque de uma vaga: um PIX do Abacate Pay por pedido. A vaga
// guarda só até quando está em destaque (`vacancies.boosted_until`); o
// histórico de quem pagou, quanto e por quantos dias fica aqui.
@Entity("vacancy_boosts")
@Index("IDX_vacancy_boosts_vacancy", ["vacancyId", "createdAt"])
export class VacancyBoost {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @ManyToOne(() => Vacancy, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "vacancy_id" })
  vacancy: Vacancy;

  @Column({ name: "vacancy_id", type: "uuid" })
  vacancyId: string;

  @Column({ name: "days", type: "integer" })
  days: number;

  // Centavos, como o Abacate Pay cobra. Inteiro: dinheiro sem ponto flutuante.
  @Column({ name: "amount_cents", type: "integer" })
  amountCents: number;

  @Column({
    name: "situation",
    type: "enum",
    enum: BoostSituation,
    enumName: "vacancy_boost_situation_enum",
    default: BoostSituation.PENDING,
  })
  situation: BoostSituation;

  // Id da cobrança no Abacate Pay (pix_char_...). É por ele que o webhook
  // acha o pedido.
  @Column({ name: "charge_id", type: "varchar", length: 100, unique: true })
  chargeId: string;

  @Column({ name: "br_code", type: "text" })
  brCode: string;

  @Column({ name: "qr_code_base64", type: "text" })
  qrCodeBase64: string;

  // Quando o PIX vence.
  @Column({ name: "pix_expires_at", type: "timestamptz" })
  pixExpiresAt: Date;

  @Column({ name: "paid_at", type: "timestamptz", nullable: true })
  paidAt: Date | null;

  // Período de destaque efetivamente aplicado quando o PIX caiu.
  @Column({ name: "boost_starts_at", type: "timestamptz", nullable: true })
  boostStartsAt: Date | null;

  @Column({ name: "boost_ends_at", type: "timestamptz", nullable: true })
  boostEndsAt: Date | null;

  // RNF07: quem pediu. RESTRICT: responsável é desativado, não apagado.
  @ManyToOne(() => Responsible, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "requested_by" })
  requestedByResponsible: Responsible;

  @Column({ name: "requested_by", type: "uuid" })
  requestedBy: string;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;
}
