import { z } from "zod";
import { chave, limparItem } from "@/lib/edital/texto";
import type { DisciplinaLida } from "@/lib/edital/conteudo-programatico";

/** Formato usado na tela: assuntos um por linha; subassunto começa com "-". */
export type DisciplinaEditavel = { nome: string; qtd: string; peso: string; assuntos: string };

export function paraEditavel(d: DisciplinaLida[]): DisciplinaEditavel[] {
  return d.map((x) => ({
    nome: x.nome,
    qtd: x.qtdQuestoes?.toString() ?? "",
    peso: x.peso?.toString() ?? "",
    assuntos: x.assuntos.map((a) => [a.nome, ...a.subassuntos.map((s) => `- ${s}`)].join("\n")).join("\n"),
  }));
}

const numeroOpcional = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v ? Number(v.replace(",", ".")) : null))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= max), msg);

const esquemaDisciplina = z.object({
  nome: z.string().trim().min(1, "Toda disciplina precisa de nome.").max(200, "Nome de disciplina muito longo."),
  qtd: numeroOpcional(500, "Quantidade de questões inválida."),
  peso: numeroOpcional(100, "Peso inválido."),
  assuntos: z.string().max(30000, "Texto de assuntos muito longo."),
});

export type NoArvore = {
  nome: string;
  chave: string;
  qtd_questoes: number | null;
  peso: number | null;
  origem: "edital" | "usuario";
  assuntos: { nome: string; chave: string; subassuntos: { nome: string; chave: string }[] }[];
};

export type ResultadoArvore = { ok: true; arvore: NoArvore[] } | { ok: false; erro: string };

/** Converte e valida o que a pessoa editou na tela no formato salvo no banco. */
export function montarArvore(entrada: unknown, nomesDoEdital: string[] = []): ResultadoArvore {
  const lista = z.array(esquemaDisciplina).max(60, "Máximo de 60 disciplinas.").safeParse(entrada);
  if (!lista.success) return { ok: false, erro: lista.error.issues[0].message };

  const doEdital = new Set(nomesDoEdital.map(chave));
  const vistas = new Set<string>();
  const arvore: NoArvore[] = [];
  for (const d of lista.data) {
    const k = chave(d.nome);
    if (!k) return { ok: false, erro: "Toda disciplina precisa de nome." };
    if (vistas.has(k)) return { ok: false, erro: `A disciplina "${d.nome}" aparece duas vezes.` };
    vistas.add(k);

    const assuntos: NoArvore["assuntos"] = [];
    for (const linhaBruta of d.assuntos.split("\n")) {
      const ehSub = /^\s*[-–•]/.test(linhaBruta);
      const nome = limparItem(linhaBruta).slice(0, 300);
      if (!nome) continue;
      const ka = chave(nome);
      if (!ka) continue;
      if (ehSub && assuntos.length) {
        const pai = assuntos[assuntos.length - 1];
        if (!pai.subassuntos.some((s) => s.chave === ka)) pai.subassuntos.push({ nome, chave: ka });
      } else if (!assuntos.some((a) => a.chave === ka)) {
        assuntos.push({ nome, chave: ka, subassuntos: [] });
      }
    }
    if (assuntos.length > 400) return { ok: false, erro: `"${d.nome}" tem assuntos demais (máximo 400).` };
    arvore.push({
      nome: d.nome,
      chave: k,
      qtd_questoes: d.qtd === null ? null : Math.round(d.qtd),
      peso: d.peso,
      origem: doEdital.has(k) ? "edital" : "usuario",
      assuntos,
    });
  }
  return { ok: true, arvore };
}
