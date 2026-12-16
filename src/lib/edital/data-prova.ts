import { chave } from "./texto";

export type CandidatoData = { data: string; trecho: string; pontuacao: number };
export type ResultadoData = {
  data: string | null;
  trecho: string | null;
  confianca: "alta" | "media" | "baixa" | "nenhuma";
  candidatos: CandidatoData[];
};

const MESES: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

const CHAVES_PROVA = [
  "data da prova", "data das provas", "prova objetiva", "provas objetivas", "aplicacao da prova",
  "aplicacao das provas", "realizacao da prova", "realizacao das provas", "provas serao aplicadas",
  "prova sera aplicada", "provas serao realizadas", "prova sera realizada", "data provavel",
];
const CHAVES_CONTRARIAS = [
  "inscric", "recurso", "isencao", "pagamento", "boleto", "publicacao", "resultado", "homologacao",
  "gabarito", "convocacao", "edital de abertura", "nomeacao",
];

function iso(d: number, m: number, a: number): string | null {
  if (a < 100) a += 2000;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Encontra todas as datas escritas no texto (dd/mm/aaaa, dd.mm.aaaa ou "dd de mês de aaaa"). */
export function encontrarDatas(texto: string): { data: string; inicio: number; fim: number }[] {
  const achados: { data: string; inicio: number; fim: number }[] = [];
  for (const m of texto.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) {
    const d = iso(+m[1], +m[2], +m[3]);
    if (d) achados.push({ data: d, inicio: m.index!, fim: m.index! + m[0].length });
  }
  for (const m of texto.matchAll(/\b(\d{1,2})º?\s+de\s+([a-zçA-ZÇ]+)\s+de\s+(\d{4})\b/g)) {
    const mes = MESES[chave(m[2])];
    const d = mes ? iso(+m[1], mes, +m[3]) : null;
    if (d) achados.push({ data: d, inicio: m.index!, fim: m.index! + m[0].length });
  }
  return achados.sort((a, b) => a.inicio - b.inicio);
}

/**
 * Procura a data da prova. Só considera datas com uma expressão típica de
 * "aplicação/realização da prova" por perto. Nunca escolhe sozinha quando
 * há datas diferentes com a mesma força: devolve confiança baixa para o
 * candidato conferir.
 */
export function detectarDataProva(texto: string): ResultadoData {
  const candidatos: CandidatoData[] = [];
  for (const achado of encontrarDatas(texto)) {
    const antes = texto.slice(Math.max(0, achado.inicio - 160), achado.inicio);
    const depois = texto.slice(achado.fim, achado.fim + 40);
    const linhaAntes = antes.split("\n").slice(-2).join(" ");
    const janela = chave(`${linhaAntes} ${depois}`);
    const perto = chave(antes.slice(-70));

    let pontuacao = 0;
    for (const k of CHAVES_PROVA) {
      if (perto.includes(k)) pontuacao += 3;
      else if (janela.includes(k)) pontuacao += 1;
    }
    if (pontuacao === 0) continue;
    for (const k of CHAVES_CONTRARIAS) if (perto.includes(k)) pontuacao -= 3;
    if (pontuacao <= 0) continue;

    // Trecho para conferência: só a frase/linha onde a data aparece
    const inicioFrase = Math.max(antes.lastIndexOf("\n"), antes.search(/[.;]\s[^.;]*$/) + 1);
    const fimFrase = depois.search(/[\n;]|\.\s/);
    const trecho = `${antes.slice(Math.max(0, inicioFrase))}${texto.slice(achado.inicio, achado.fim)}${fimFrase === -1 ? depois : depois.slice(0, fimFrase)}`
      .replace(/\s+/g, " ")
      .trim()
      .slice(-200);
    candidatos.push({ data: achado.data, trecho, pontuacao });
  }

  if (!candidatos.length) return { data: null, trecho: null, confianca: "nenhuma", candidatos: [] };

  candidatos.sort((a, b) => b.pontuacao - a.pontuacao);
  const melhor = candidatos[0];
  const empatadas = new Set(candidatos.filter((c) => c.pontuacao === melhor.pontuacao).map((c) => c.data));
  const confianca = empatadas.size > 1 ? "baixa" : melhor.pontuacao >= 3 ? "alta" : "media";
  return { data: melhor.data, trecho: melhor.trecho, confianca, candidatos };
}
