import { extractText, getDocumentProxy } from "unpdf";

export const TAMANHO_MAX_EDITAL = 20 * 1024 * 1024; // 20 MB
export const PAGINAS_MAX = 400;

export type ResultadoPdf =
  | { status: "concluida"; texto: string; paginas: number }
  | { status: "requer_ocr"; paginas: number; erro: string }
  | { status: "falhou"; erro: string; paginas?: number };

/** Verificações baratas antes de abrir o arquivo. */
export function validarArquivoPdf(bytes: Uint8Array): string | null {
  if (bytes.byteLength === 0) return "O arquivo está vazio.";
  if (bytes.byteLength > TAMANHO_MAX_EDITAL) return "O arquivo passa de 20 MB.";
  const cabecalho = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (!cabecalho.includes("%PDF-")) return "O arquivo não é um PDF válido.";
  return null;
}

/** Extrai o texto do PDF uma única vez. Não usa IA. */
export async function extrairTextoPdf(
  bytes: Uint8Array,
  opcoes: { minimoCaracteres?: number; mensagemSemTexto?: string } = {},
): Promise<ResultadoPdf> {
  const invalido = validarArquivoPdf(bytes);
  if (invalido) return { status: "falhou", erro: invalido };

  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (e) {
    const nome = (e as { name?: string })?.name ?? "";
    if (nome === "PasswordException")
      return { status: "falhou", erro: "O PDF está protegido por senha. Envie uma versão sem senha." };
    return { status: "falhou", erro: "Não foi possível abrir o PDF. O arquivo pode estar corrompido." };
  }

  try {
    const paginas = pdf.numPages;
    if (paginas > PAGINAS_MAX)
      return { status: "falhou", paginas, erro: `O PDF tem ${paginas} páginas; o limite é ${PAGINAS_MAX}.` };

    const { text } = await extractText(pdf, { mergePages: false });
    const texto = (text as string[]).join("\n\n");
    const caracteres = texto.replace(/\s/g, "").length;
    // Documentos curtos (ex.: gabarito de uma página) usam um mínimo menor.
    if (caracteres < (opcoes.minimoCaracteres ?? Math.max(50, paginas * 20))) {
      return {
        status: "requer_ocr",
        paginas,
        erro:
          opcoes.mensagemSemTexto ??
          "O PDF parece ser uma imagem escaneada, sem texto selecionável. Envie o edital oficial em PDF com texto ou cadastre o conteúdo manualmente.",
      };
    }
    return { status: "concluida", texto, paginas };
  } catch {
    return { status: "falhou", erro: "Não foi possível ler o texto do PDF." };
  } finally {
    await pdf.cleanup?.().catch?.(() => {});
  }
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
