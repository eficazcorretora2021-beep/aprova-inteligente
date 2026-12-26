import { chave } from "@/lib/edital/texto";
import { sugerirBanca, BANCAS } from "@/lib/edital/banca";
import type { ResultadoBusca } from "./tipos";

/** Busca automática: a partir só do nome do concurso, com ou sem cargo (3 consultas). */
export function consultasAutomaticas(nome: string, cargo: string | null): { texto: string; bancas: boolean }[] {
  const alvo = [nome.trim(), cargo?.trim()].filter(Boolean).join(" ");
  return [
    { texto: `concurso ${alvo} prova objetiva caderno de questões gabarito definitivo`, bancas: true },
    { texto: `concurso público ${nome.trim()} página do concurso edital provas gabaritos`, bancas: true },
    { texto: `último concurso ${nome.trim()} ano banca organizadora provas anteriores gabarito`, bancas: false },
  ];
}

export const DOMINIOS_BANCAS = [
  "cebraspe.org.br", "fgv.br", "concursosfcc.com.br", "vunesp.com.br", "cesgranrio.org.br", "ibfc.org.br",
  "idecan.org.br", "institutoaocp.org.br", "quadrix.org.br", "iades.com.br", "fundatec.org.br", "consulplan.net",
  "ibade.org.br", "objetivas.com.br", "fepese.org.br", "institutoaccess.org.br", "selecon.org.br", "funrio.org.br",
  "comperve.ufrn.br", "cespe.unb.br", "institutoconsulplan.org.br", "fsaduconcursos.org.br", "aocp.com.br", "legalleconcursos.com.br",
  "fundep.br", "gestaodeconcursos.com.br", "avalia.org.br", "nucepe.uespi.br",
];
const REPOSITORIOS_PUBLICOS = ["pciconcursos.com.br"];
// Sites que exigem assinatura para ver as provas: não são recomendados como fonte gratuita
const BLOQUEADOS = ["qconcursos.com", "estrategiaconcursos.com.br", "grancursosonline.com.br", "tecconcursos.com.br"];

export type FonteClassificada = ResultadoBusca & {
  dominio: string;
  tipo: "site_banca" | "site_orgao" | "diario_oficial" | "repositorio_publico" | "outro";
  confiabilidade: 1 | 2 | 3 | 4 | 5;
  ehPdf: boolean;
  ano: number | null;
  banca: string | null;
};

const termina = (dominio: string, sufixo: string) => dominio === sufixo || dominio.endsWith(`.${sufixo}`);

/** Classifica e filtra resultados: só links que parecem prova/gabarito, sem sites pagos. */
export function classificarResultados(resultados: ResultadoBusca[], anoAtual: number): FonteClassificada[] {
  const vistos = new Set<string>();
  const saida: FonteClassificada[] = [];
  for (const r of resultados) {
    let u: URL;
    try {
      u = new URL(r.url);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    const dominio = u.hostname.toLowerCase().replace(/^www\./, "");
    if (BLOQUEADOS.some((b) => termina(dominio, b))) continue;
    const texto = chave(`${r.titulo} ${r.trecho} ${u.pathname}`);
    if (!/\b(prova|provas|gabarito|caderno|questoes)\b/.test(texto)) continue;
    const limpa = `${u.origin}${u.pathname}${u.search}`;
    if (vistos.has(limpa)) continue;
    vistos.add(limpa);

    let tipo: FonteClassificada["tipo"] = "outro";
    let confiabilidade: FonteClassificada["confiabilidade"] = 2;
    if (DOMINIOS_BANCAS.some((d) => termina(dominio, d))) [tipo, confiabilidade] = ["site_banca", 5];
    else if (/\.(gov|jus|mp|leg|def)\.br$/.test(dominio) && /diario|doe|dom|dou/.test(texto + dominio)) [tipo, confiabilidade] = ["diario_oficial", 4];
    else if (/\.(gov|jus|mp|leg|def|mil)\.br$/.test(dominio)) [tipo, confiabilidade] = ["site_orgao", 4];
    else if (REPOSITORIOS_PUBLICOS.some((d) => termina(dominio, d))) [tipo, confiabilidade] = ["repositorio_publico", 3];

    const anos = [...`${r.titulo} ${r.trecho} ${u.pathname}`.matchAll(/\b(19[89]\d|20\d\d)\b/g)]
      .map((m) => Number(m[1]))
      .filter((a) => a <= anoAtual);
    const banca =
      sugerirBanca(`${r.titulo} ${r.trecho} ${r.titulo}`)?.sigla ??
      BANCAS.find((b) => DOMINIOS_BANCAS.some((d) => termina(dominio, d) && d.startsWith(b.termos[0].split(" ")[0])))?.sigla ??
      null;

    saida.push({
      ...r,
      url: limpa,
      dominio,
      tipo,
      confiabilidade,
      ehPdf: /\.pdf$/i.test(u.pathname),
      ano: anos.length ? Math.max(...anos) : null,
      banca,
    });
  }
  return saida.sort((a, b) => b.confiabilidade - a.confiabilidade || Number(b.ehPdf) - Number(a.ehPdf));
}
