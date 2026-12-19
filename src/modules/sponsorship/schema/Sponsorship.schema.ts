import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Admin } from "../../admin/schema/Admin.schema";
import { SponsorshipPosition } from "../types/SponsorshipEnums";

// RF38: patrocínio direto. A negociação é fora do site; aqui o admin só
// registra o que foi contratado e o site exibe no período.
@Entity("sponsorships")
@Index("IDX_sponsorships_position_period", ["position", "startsOn", "endsOn"])
export class Sponsorship {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "sponsor", type: "varchar", length: 120 })
  sponsor: string;

  @Column({ name: "image_url", type: "varchar", length: 500 })
  imageUrl: string;

  @Column({ name: "link", type: "varchar", length: 500 })
  link: string;

  @Column({
    name: "position",
    type: "enum",
    enum: SponsorshipPosition,
    enumName: "sponsorship_position_enum",
  })
  position: SponsorshipPosition;

  // Período em DIAS de calendário no fuso de negócio, inclusivo nas duas
  // pontas: "de 01/03 a 31/03" aparece no dia 31 inteiro.
  @Column({ name: "starts_on", type: "date" })
  startsOn: string;

  @Column({ name: "ends_on", type: "date" })
  endsOn: string;

  // Valor contratado, para o controle do admin. Nunca sai na rota pública.
  @Column({
    name: "monthly_value",
    type: "numeric",
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  monthlyValue: number | null;

  // RNF07: quem cadastrou. RESTRICT: admin é desativado, não apagado.
  @ManyToOne(() => Admin, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "created_by" })
  createdByAdmin: Admin;

  @Column({ name: "created_by", type: "uuid" })
  createdBy: string;

  // RNF07: quem fez a última alteração. Nulo enquanto ninguém alterou.
  @ManyToOne(() => Admin, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn({ name: "updated_by" })
  updatedByAdmin: Admin | null;

  @Column({ name: "updated_by", type: "uuid", nullable: true })
  updatedBy: string | null;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;

  @Column({ name: "updated_at", type: "timestamptz", default: () => "now()" })
  updatedAt: Date;
}
