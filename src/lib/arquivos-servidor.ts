import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Buckets com arquivos pessoais. Todos guardam os arquivos dentro de uma pasta com o id do usuário. */
export const BUCKETS_PESSOAIS = ["editais", "provas", "audios"] as const;

/** Lista todos os arquivos dentro de uma pasta, descendo nas subpastas. */
export async function listarArquivos(admin: SupabaseClient, bucket: string, pasta: string): Promise<string[]> {
  const arquivos: string[] = [];
  const pendentes = [pasta];
  while (pendentes.length) {
    const atual = pendentes.pop()!;
    for (let pagina = 0; ; pagina++) {
      const { data, error } = await admin.storage.from(bucket).list(atual, { limit: 1000, offset: pagina * 1000 });
      if (error) throw new Error(`Não foi possível listar ${bucket}/${atual}`);
      for (const item of data ?? []) {
        const caminho = `${atual}/${item.name}`;
        // Pastas vêm sem id; arquivos têm id
        if (item.id) arquivos.push(caminho);
        else pendentes.push(caminho);
      }
      if ((data?.length ?? 0) < 1000) break;
    }
  }
  return arquivos;
}

/** Apaga todos os arquivos pessoais do usuário (LGPD: exclusão de conta). Devolve quantos apagou. */
export async function apagarArquivosDoUsuario(admin: SupabaseClient, userId: string): Promise<number> {
  let total = 0;
  for (const bucket of BUCKETS_PESSOAIS) {
    const arquivos = await listarArquivos(admin, bucket, userId);
    for (let i = 0; i < arquivos.length; i += 100) {
      const lote = arquivos.slice(i, i + 100);
      const { error } = await admin.storage.from(bucket).remove(lote);
      if (error) throw new Error(`Não foi possível apagar arquivos de ${bucket}`);
      total += lote.length;
    }
  }
  return total;
}
