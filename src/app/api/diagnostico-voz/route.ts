import { NextResponse } from "next/server";
import { obterProvedorVoz } from "@/lib/ia/config";
import type { Fala } from "@/lib/ia/voz";

// TEMPORÁRIO: testa o serviço de voz com a chave real. Nada é gravado. Será removido.
export const maxDuration = 120;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = process.env.DIAG_TOKEN;
  if (!token || token.length < 32 || url.searchParams.get("t") !== token) return new NextResponse("Não encontrado", { status: 404 });
  const voz = obterProvedorVoz();
  if (!voz) return NextResponse.json({ erro: "sem chave" });
  const falas: Fala[] = [
    { quem: "professor", texto: "Hoje vamos revisar as funções administrativas: planejar, organizar, dirigir e controlar." },
    { quem: "aluno", texto: "Professor, eu sempre confundo organizar com planejar." },
  ];
  try {
    const a = await voz.gerarDialogo(falas);
    return NextResponse.json({ ok: true, modelo: voz.modelo, bytes: a.audio.length, mime: a.mime, tokens: [a.tokensEntrada, a.tokensSaida] });
  } catch (e) {
    return NextResponse.json({ ok: false, modelo: voz.modelo, erro: e instanceof Error ? e.message : "falha" });
  }
}
