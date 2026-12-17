import { NextResponse } from "next/server";
import { obterProvedorBusca } from "@/lib/busca/config";
import { obterProvedorYoutube } from "@/lib/youtube/config";

// TEMPORÁRIO: confere se as chaves de busca (Tavily) e do YouTube funcionam. Nada é gravado. Será removido.
async function testar(f: () => Promise<unknown[]>) {
  try {
    const r = await f();
    return { ok: true, resultados: r.length, exemplo: r.slice(0, 2) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha" };
  }
}

export async function GET(req: Request) {
  const token = process.env.DIAG_TOKEN;
  if (!token || token.length < 32 || new URL(req.url).searchParams.get("t") !== token) return new NextResponse("Não encontrado", { status: 404 });
  const busca = obterProvedorBusca();
  const yt = obterProvedorYoutube();
  return NextResponse.json({
    busca: busca ? { provedor: busca.nome, ...(await testar(() => busca.buscar("prova UFPE assistente em administração FADE", 3))) } : "sem chave",
    youtube: yt ? await testar(() => yt.buscar("aula raciocínio lógico porcentagem")) : "sem chave",
  });
}
