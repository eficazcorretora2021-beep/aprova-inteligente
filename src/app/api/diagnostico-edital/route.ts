import { NextResponse } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { interpretarEdital } from "@/lib/edital/interpretar";
import { lerEditalComIA } from "@/lib/edital/ler-com-ia";

// TEMPORÁRIO: conferência da leitura com IA num edital real, sem gravar nada no edital.
// Só funciona com DIAG_TOKEN configurado; será removido depois do teste.
export const maxDuration = 180;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = process.env.DIAG_TOKEN;
  if (!token || token.length < 32 || url.searchParams.get("t") !== token) return new NextResponse("Não encontrado", { status: 404 });
  const id = url.searchParams.get("edital") ?? "";
  const admin = criarClienteAdmin();
  const { data: e } = await admin.from("editais").select("sha256, texto_extraido, concurso_id").eq("id", id).maybeSingle();
  const { data: c } = e ? await admin.from("concursos").select("cargo, user_id").eq("id", e.concurso_id).maybeSingle() : { data: null };
  if (!e?.texto_extraido || !c) return NextResponse.json({ erro: "edital não encontrado" }, { status: 404 });
  const inicio = Date.now();
  const r = await lerEditalComIA({ userId: c.user_id, sha: e.sha256, textoBruto: e.texto_extraido, cargo: c.cargo, regras: interpretarEdital(e.texto_extraido) });
  return NextResponse.json({ ms: Date.now() - inicio, ...r });
}
