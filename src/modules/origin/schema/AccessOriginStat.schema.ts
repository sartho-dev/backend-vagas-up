import { Column, Entity, PrimaryColumn } from "typeorm";

// RF43: contagem por origem e por dia, AGREGADA. Não há coluna de pessoa,
// sessão, IP ou vaga: a linha diz só "no dia D, a origem O trouxe N visitas
// e M candidaturas". É o que basta para saber quanto o Instagram traz, e não
// tem como ligar a contagem a alguém.
@Entity("access_origin_stats")
export class AccessOriginStat {
  // Dia de calendário no fuso de negócio.
  @PrimaryColumn({ name: "day", type: "date" })
  day: string;

  @PrimaryColumn({ name: "origin", type: "varchar", length: 30 })
  origin: string;

  @Column({ name: "visits", type: "integer", default: 0 })
  visits: number;

  @Column({ name: "applications", type: "integer", default: 0 })
  applications: number;
}
