import { z } from "zod";
import { MAX_BOOST_DAYS, MIN_BOOST_DAYS } from "../types/BoostEnums";

export const requestBoostSchema = z
  .object({
    days: z
      .number({ error: "Informe quantos dias de destaque" })
      .int("Os dias são um número inteiro")
      .min(MIN_BOOST_DAYS, `O destaque é de pelo menos ${MIN_BOOST_DAYS} dia`)
      .max(MAX_BOOST_DAYS, `O destaque é de no máximo ${MAX_BOOST_DAYS} dias`),
  })
  .strict();

export type RequestBoostInput = z.infer<typeof requestBoostSchema>;
