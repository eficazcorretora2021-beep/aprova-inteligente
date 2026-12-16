/** Remove acentos, baixa caixa e deixa só letras/números separados por espaço. */
export function chave(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Limpa o texto extraído do PDF: hifenização, espaços e quebras. */
export function normalizarTexto(bruto: string): string {
  return bruto
    .replace(/\r\n?/g, "\n")
    .replace(/­/g, "") // hífen invisível
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2") // palavra quebrada no fim da linha
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function limparItem(item: string): string {
  return item
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—•·*;:,.]+/, "")
    .replace(/[\s;:,.]+$/, "")
    .trim();
}

export function capitalizarTitulo(nome: string): string {
  const minusculas = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "em", "na", "no", "para", "com"]);
  return nome
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}
