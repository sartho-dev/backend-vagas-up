import { z } from "zod";
import { BOOST_PACKAGE_DAYS, BoostPackageDays } from "../types/BoostEnums";

const PACKAGES_TEXT = BOOST_PACKAGE_DAYS.join(", ").replace(/, (\d+)$/, " ou $1");

export const requestBoostSchema = z
  .object({
    days: z
      .number({ error: "Escolha um pacote de destaque" })
      .int("Os dias são um número inteiro")
      .refine(
        (d): d is BoostPackageDays => (BOOST_PACKAGE_DAYS as readonly number[]).includes(d),
        `Os pacotes de destaque são de ${PACKAGES_TEXT} dias`,
      )
      .describe(`Dias do pacote: ${PACKAGES_TEXT}`),
  })
  .strict();

export type RequestBoostInput = { days: BoostPackageDays };
