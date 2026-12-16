import { z } from "zod";

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const DIAS = [
  { valor: 1, rotulo: "Seg" }, { valor: 2, rotulo: "Ter" }, { valor: 3, rotulo: "Qua" },
  { valor: 4, rotulo: "Qui" }, { valor: 5, rotulo: "Sex" }, { valor: 6, rotulo: "Sáb" }, { valor: 0, rotulo: "Dom" },
] as const;

export const HORARIOS = [
  { valor: "manha", rotulo: "Manhã" }, { valor: "tarde", rotulo: "Tarde" }, { valor: "noite", rotulo: "Noite" },
  { valor: "madrugada", rotulo: "Madrugada" }, { valor: "variavel", rotulo: "Varia" },
] as const;

export const NIVEIS = [
  { valor: "iniciante", rotulo: "Iniciante (estou começando)" },
  { valor: "basico", rotulo: "Básico (já vi alguns conteúdos)" },
  { valor: "intermediario", rotulo: "Intermediário (já estudei boa parte)" },
  { valor: "avancado", rotulo: "Avançado (revisando para a prova)" },
] as const;

const textoOpcional = (max: number) =>
  z.string().trim().max(max, `Máximo de ${max} caracteres.`).transform((v) => v || null);

const dataOpcional = z
  .string()
  .trim()
  .transform((v) => v || null)
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida.");

export const esquemaConcurso = z
  .object({
    nome: z.string().trim().min(1, "Informe o nome do concurso.").max(200),
    orgao: textoOpcional(200),
    estado: z
      .string()
      .transform((v) => v || null)
      .refine((v) => v === null || (UFS as readonly string[]).includes(v), "Estado inválido."),
    municipio: textoOpcional(120),
    cargo: z.string().trim().min(1, "Informe o cargo pretendido.").max(200),
    banca_nome: textoOpcional(120),
    numero_edital: textoOpcional(60),
    data_publicacao_edital: dataOpcional,
    data_prova: dataOpcional,
    link_edital: z
      .string()
      .trim()
      .transform((v) => v || null)
      .refine((v) => v === null || /^https?:\/\/[^\s]+$/i.test(v), "O link precisa começar com http:// ou https://."),
    horas_por_dia: z.coerce
      .number({ error: "Informe as horas por dia." })
      .min(0.5, "Mínimo de 30 minutos por dia.")
      .max(16, "Máximo de 16 horas por dia."),
    dias_semana: z
      .array(z.coerce.number().int().min(0).max(6))
      .min(1, "Escolha pelo menos um dia da semana.")
      .transform((d) => [...new Set(d)].sort()),
    horario_preferencial: z
      .string()
      .transform((v) => v || null)
      .refine((v) => v === null || HORARIOS.some((h) => h.valor === v), "Horário inválido."),
    nivel_inicial: z.enum(["iniciante", "basico", "intermediario", "avancado"], { error: "Escolha o nível." }),
    ja_estudou: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
    data_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de início."),
  })
  .refine((d) => !d.data_prova || d.data_prova >= d.data_inicio, {
    path: ["data_prova"],
    message: "A data da prova não pode ser anterior ao início dos estudos.",
  });

export type DadosConcurso = z.output<typeof esquemaConcurso>;

export function lerFormularioConcurso(form: FormData) {
  const v = (k: string) => {
    const x = form.get(k);
    return typeof x === "string" ? x : "";
  };
  return {
    nome: v("nome"), orgao: v("orgao"), estado: v("estado"), municipio: v("municipio"), cargo: v("cargo"),
    banca_nome: v("banca_nome"), numero_edital: v("numero_edital"),
    data_publicacao_edital: v("data_publicacao_edital"), data_prova: v("data_prova"), link_edital: v("link_edital"),
    horas_por_dia: v("horas_por_dia").replace(",", "."), dias_semana: form.getAll("dias_semana").map(String),
    horario_preferencial: v("horario_preferencial"), nivel_inicial: v("nivel_inicial"),
    ja_estudou: v("ja_estudou"), data_inicio: v("data_inicio"),
  };
}
