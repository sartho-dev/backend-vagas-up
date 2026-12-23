import { Setting } from "../schema/Setting.schema";
import { SettingKey } from "../types/PricingEnums";

export interface ISettingRepository {
  list(): Promise<Setting[]>;

  findByKey(key: SettingKey): Promise<Setting | null>;

  // Insere ou atualiza: a linha nasce na primeira vez que o admin
  // configura a chave, não na migration (chave sem valor é ausência de
  // configuração, não string vazia).
  upsert(key: SettingKey, value: string, adminId: string): Promise<Setting>;

  // Apagar a linha é como se desliga a configuração — o `GET` volta a
  // devolver `value: null`. Guardar "" significaria "configurado como
  // vazio", que não é a mesma coisa.
  remove(key: SettingKey): Promise<void>;
}
