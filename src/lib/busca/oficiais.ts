import { DOMINIOS_BANCAS } from "./consultas";

const termina = (dominio: string, sufixo: string) => dominio === sufixo || dominio.endsWith(`.${sufixo}`);

/** Sites de onde o sistema baixa provas sozinho: bancas conhecidas e órgãos públicos. */
export function fonteOficial(endereco: string): boolean {
  let u: URL;
  try {
    u = new URL(endereco);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const d = u.hostname.toLowerCase();
  return DOMINIOS_BANCAS.some((b) => termina(d, b)) || /\.(gov|jus|mp|leg|def|mil|edu)\.br$/.test(d);
}

export const ehPdf = (endereco: string) => {
  try {
    return /\.pdf$/i.test(new URL(endereco).pathname);
  } catch {
    return false;
  }
};

/**
 * Página do concurso no site da banca a partir de um resultado de busca. No Cebraspe, a
 * página pública e os PDFs ficam em cdn.cebraspe.org.br/concursos/NOME/. PDFs soltos de
 * outras bancas não dizem de que página vieram (null).
 */
export function paginaDoConcurso(endereco: string): string | null {
  if (!fonteOficial(endereco)) return null;
  const u = new URL(endereco);
  if (termina(u.hostname.toLowerCase(), "cebraspe.org.br")) {
    const nome = u.pathname.match(/^\/concursos\/([^/]+)/i)?.[1];
    return nome ? `https://cdn.cebraspe.org.br/concursos/${nome}/` : null;
  }
  if (ehPdf(endereco)) return null;
  u.hash = "";
  return u.toString();
}

export type LinkPagina = { url: string; rotulo: string; contexto: string };

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ordm: "º", ordf: "ª", ndash: "–", mdash: "—" };
const ACENTOS: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" };
const codigo = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
export function textoHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codigo(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => codigo(Number(n)))
    .replace(/&([a-z])(acute|grave|circ|tilde|uml|cedil);/gi, (_, l, a) => (l + ACENTOS[a.toLowerCase()]).normalize("NFC"))
    .replace(/&([a-z]+);/gi, (t, n) => ENTIDADES[n.toLowerCase()] ?? t)
    .replace(/\s+/g, " ")
    .trim();
}

/** Links da página com o texto deles e o título que vem antes (ex.: "Analista Bancário 1" antes de "Tipo 1"). */
export function extrairLinks(html: string, base: string): { titulo: string; links: LinkPagina[] } {
  const corpo = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|nav|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const titulo = textoHtml(corpo.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200);
  const links: LinkPagina[] = [];
  const vistos = new Set<string>();
  let fim = 0;
  let antes = "";
  for (const m of corpo.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const texto = textoHtml(corpo.slice(fim, m.index).replace(/^[\s\S]*<title[\s\S]*?<\/title>/i, ""));
    if (texto.length > 3) antes = texto.slice(-160);
    fim = m.index + m[0].length;
    const href = m[1].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const alvo = textoHtml(href?.[1] ?? href?.[2] ?? href?.[3] ?? "");
    if (!alvo || /^(#|javascript:|mailto:|tel:)/i.test(alvo)) continue;
    let url: string;
    try {
      url = new URL(alvo, base).toString();
    } catch {
      continue;
    }
    if (vistos.has(url)) continue;
    vistos.add(url);
    links.push({ url, rotulo: textoHtml(m[2]).slice(0, 200), contexto: antes });
  }
  return { titulo, links };
}
