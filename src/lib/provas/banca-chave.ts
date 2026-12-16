import { BANCAS } from "@/lib/edital/banca";
import { chave } from "@/lib/edital/texto";

/** Normaliza o nome da banca para comparar ("Cespe", "CEBRASPE", "Cebraspe/UnB" → "cebraspe"). */
export function bancaChave(nome: string | null | undefined): string | null {
  if (!nome?.trim()) return null;
  const k = chave(nome);
  const b = BANCAS.find((x) => chave(x.sigla) === k || x.termos.some((t) => ` ${k} `.includes(` ${t} `)));
  return b ? chave(b.sigla) : k;
}
