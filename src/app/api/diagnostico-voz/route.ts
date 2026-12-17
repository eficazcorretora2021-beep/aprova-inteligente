import { NextResponse } from "next/server";

// TEMPORÁRIO: testa variações do pedido ao serviço de voz com a chave real. Nada é gravado. Será removido.
export const maxDuration = 300;

const conteudo = (comEstilo: boolean) => [
  { type: "text", text: "Hoje vamos revisar as funções administrativas.", annotations: [{ type: "speech_metadata", speaker: "Professor", ...(comEstilo ? { style: "professor brasileiro paciente, didático e calmo" } : {}) }] },
  { type: "text", text: "Professor, eu sempre confundo organizar com planejar.", annotations: [{ type: "speech_metadata", speaker: "Aluno", ...(comEstilo ? { style: "estudante curioso e simpático" } : {}) }] },
];
const speakers = { speech_config: { speakers: [{ speaker: "Professor", voice: "Charon" }, { speaker: "Aluno", voice: "Leda" }] } };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = process.env.DIAG_TOKEN;
  if (!token || token.length < 32 || url.searchParams.get("t") !== token) return new NextResponse("Não encontrado", { status: 404 });
  const chave = process.env.GEMINI_API_KEY!.trim();
  const modelo = url.searchParams.get("m") ?? "gemini-3.8-flash-lite-tts";
  const base = { model: modelo, input: [{ type: "user_input", content: conteudo(true) }], response_format: { type: "audio" }, generation_config: speakers };
  const variantes: Record<string, object> = {
    minimo: base,
    sem_estilo: { ...base, input: [{ type: "user_input", content: conteudo(false) }] },
    com_store_false: { ...base, store: false },
    com_formato: { ...base, response_format: { type: "audio", mime_type: "audio/wav", sample_rate: 16000 } },
  };
  const so = url.searchParams.get("v");
  const saida: Record<string, unknown> = {};
  for (const [nome, corpo] of Object.entries(variantes)) {
    if (so && so !== nome) continue;
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(90_000),
    });
    const txt = await r.text();
    saida[nome] = r.ok ? { status: r.status, tamanho: txt.length } : { status: r.status, erro: txt.slice(0, 600) };
  }
  return NextResponse.json({ modelo, saida });
}
