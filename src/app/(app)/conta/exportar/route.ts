import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { BUCKETS_PESSOAIS, listarArquivos } from "@/lib/arquivos-servidor";
import { hojeBrasil } from "@/lib/datas";
import { TABELAS_PESSOAIS as TABELAS } from "@/lib/exportar-tabelas";


/**
 * LGPD (acesso e portabilidade): baixa todos os dados da pessoa em JSON.
 * Lê com a sessão dela (RLS), então nunca inclui dados de outra pessoa.
 */
export async function GET() {
  const supabase = await criarClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ erro: "Entre na sua conta para baixar seus dados." }, { status: 401 });

  const dados: Record<string, unknown[]> = {};
  for (const [tabela, dono] of TABELAS) {
    const linhas: unknown[] = [];
    for (let pagina = 0; ; pagina++) {
      const { data, error } = await supabase.from(tabela).select("*").eq(dono, userId).range(pagina * 1000, pagina * 1000 + 999);
      if (error) return NextResponse.json({ erro: "Não foi possível reunir seus dados agora. Tente novamente." }, { status: 500 });
      linhas.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) break;
    }
    dados[tabela] = linhas;
  }
  const arquivos: Record<string, string[]> = {};
  const admin = criarClienteAdmin();
  for (const b of BUCKETS_PESSOAIS) arquivos[b] = await listarArquivos(admin, b, userId).catch(() => []);
  await supabase.from("registro_operacoes").insert({ acao: "dados_exportados" });

  const corpo = JSON.stringify(
    {
      aviso: "Cópia dos seus dados no Aprova Inteligente. Os arquivos (PDFs e áudios) estão listados pelo nome; baixe-os nas telas do sistema.",
      gerado_em: new Date().toISOString(),
      usuario_id: userId,
      dados,
      arquivos,
    },
    null,
    2,
  );
  return new NextResponse(corpo, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="aprova-inteligente-meus-dados-${hojeBrasil()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
