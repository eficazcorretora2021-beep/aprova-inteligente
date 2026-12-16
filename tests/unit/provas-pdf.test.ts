import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extrairTextoPdf } from "@/lib/edital/pdf";
import { extrairQuestoes } from "@/lib/provas/extrair-questoes";
import { lerGabarito } from "@/lib/provas/gabarito";

const ler = async (n: string, minimoCaracteres?: number) => {
  const r = await extrairTextoPdf(new Uint8Array(readFileSync(`tests/fixtures/provas/pdfs/${n}`)), { minimoCaracteres });
  if (r.status !== "concluida") throw new Error(`falhou: ${r.status}`);
  return r.texto;
};

describe("provas em PDF (texto passando pelo leitor de PDF)", () => {
  it("extrai as mesmas questões do PDF que do texto puro", async () => {
    const doPdf = extrairQuestoes(await ler("prova-a.pdf")).questoes;
    const doTxt = extrairQuestoes(readFileSync("tests/fixtures/provas/prova-a.txt", "utf-8")).questoes;
    expect(doPdf.map((q) => q.numero)).toEqual(doTxt.map((q) => q.numero));
    expect(doPdf.map((q) => q.alternativas.length)).toEqual(doTxt.map((q) => q.alternativas.length));
  });
  it("lê gabaritos preliminar e definitivo do PDF", async () => {
    const pre = lerGabarito(await ler("gabarito-preliminar.pdf", 10));
    const def = lerGabarito(await ler("gabarito-definitivo.pdf", 10));
    expect(pre.size).toBe(8);
    expect(def.get(7)).toBe("ANULADA");
    expect(def.get(8)).toBe("A");
  });
  it("o mínimo menor dos gabaritos ainda detecta PDF escaneado", async () => {
    const escaneado = await extrairTextoPdf(new Uint8Array(readFileSync("tests/fixtures/pdfs/edital-escaneado.pdf")), { minimoCaracteres: 10 });
    expect(escaneado.status).toBe("requer_ocr");
  });
});
