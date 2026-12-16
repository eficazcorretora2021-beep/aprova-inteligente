import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extrairTextoPdf, sha256Hex, validarArquivoPdf } from "@/lib/edital/pdf";
import { interpretarEdital } from "@/lib/edital/interpretar";

const pdf = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/pdfs/${n}`));

describe("leitura de PDF", () => {
  it("lê o texto de um PDF válido e interpreta o edital", async () => {
    const r = await extrairTextoPdf(pdf("edital-valido.pdf"));
    expect(r.status).toBe("concluida");
    if (r.status !== "concluida") return;
    expect(r.paginas).toBeGreaterThanOrEqual(1);
    const i = interpretarEdital(r.texto);
    expect(i.dataProva.data).toBe("2027-04-25");
    expect(i.disciplinas.map((d) => d.nome)).toEqual([
      "Língua Portuguesa",
      "Matemática",
      "Noções de Informática",
      "Legislação Municipal",
    ]);
    expect(i.disciplinas[0].assuntos.length).toBe(8);
    expect(i.disciplinas[0].assuntos[2].nome).toBe("Acentuação gráfica"); // linhas quebradas no PDF são unidas sem cortar palavras
  });

  it("identifica PDF escaneado (sem texto) e pede outra versão", async () => {
    const r = await extrairTextoPdf(pdf("edital-escaneado.pdf"));
    expect(r.status).toBe("requer_ocr");
  });

  it("recusa PDF protegido por senha com mensagem clara", async () => {
    const r = await extrairTextoPdf(pdf("edital-protegido.pdf"));
    expect(r).toMatchObject({ status: "falhou", erro: expect.stringMatching(/protegido por senha/) });
  });

  it("recusa arquivo que não é PDF", async () => {
    const r = await extrairTextoPdf(pdf("nao-e-pdf.pdf"));
    expect(r).toMatchObject({ status: "falhou", erro: expect.stringMatching(/não é um PDF/) });
  });

  it("recusa arquivo vazio e acima de 20 MB", () => {
    expect(validarArquivoPdf(new Uint8Array())).toMatch(/vazio/);
    const grande = new Uint8Array(20 * 1024 * 1024 + 1);
    grande.set(new TextEncoder().encode("%PDF-1.7"));
    expect(validarArquivoPdf(grande)).toMatch(/20 MB/);
  });

  it("calcula o hash do conteúdo (para não processar o mesmo edital duas vezes)", async () => {
    const a = await sha256Hex(pdf("edital-valido.pdf"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex(pdf("edital-valido.pdf"))).toBe(a);
  });
});
