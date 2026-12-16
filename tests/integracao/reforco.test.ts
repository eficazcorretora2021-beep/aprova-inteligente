import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { hojeBrasil } from "@/lib/datas";
import { somarDias } from "@/lib/planejamento/gerar";
import { wavSilencio } from "@/lib/ia/voz";

let a: Usuario;
let b: Usuario;
let assuntoA: string;
let assuntoB: string;
let planoA: string;
let aula: string;
const hoje = hojeBrasil();
const videoId = `t${randomUUID().slice(0, 10)}`;

async function preparar(u: Usuario) {
  const c = (await u.cliente.from("concursos").insert(concursoExemplo({ data_prova: somarDias(hoje, 30), data_inicio: hoje })).select().single()).data!;
  const d = (await u.cliente.from("disciplinas").insert({ concurso_id: c.id, nome: "Matemática", chave: "matematica" }).select().single()).data!;
  const assunto = (await u.cliente.from("assuntos").insert({ disciplina_id: d.id, nome: "Porcentagem", chave: "porcentagem" }).select().single()).data!.id;
  const p = await u.cliente.rpc("criar_plano", { p_concurso: c.id, p_parametros: {}, p_avisos: [], p_motivo: null, p_atividades: [] });
  return { assunto, plano: p.data as string };
}

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  ({ assunto: assuntoA, plano: planoA } = await preparar(a));
  ({ assunto: assuntoB } = await preparar(b));
  aula = (await admin.from("aulas").insert({ youtube_video_id: videoId, titulo: "Aula teste", canal_nome: "Canal", canal_id: "UC", url: `https://www.youtube.com/watch?v=${videoId}` }).select("id").single()).data!.id;
});
afterAll(async () => {
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
  await admin.from("aulas").delete().eq("id", aula);
});

describe("aulas do YouTube", () => {
  it("catálogo de aulas e cache de pesquisas só o servidor grava", async () => {
    expect((await a.cliente.from("aulas").insert({ youtube_video_id: "falso12345", url: "https://x" })).error).not.toBeNull();
    expect((await a.cliente.from("pesquisas_youtube").insert({ chave: "x", consulta: "x", video_ids: [] })).error).not.toBeNull();
    await admin.from("pesquisas_youtube").upsert({ chave: "teste-int", consulta: "x", video_ids: [videoId] });
    expect((await a.cliente.from("pesquisas_youtube").select("chave")).data).toEqual([]);
    await admin.from("pesquisas_youtube").delete().eq("chave", "teste-int");
  });
  it("dados expirados podem ser apagados, mantendo o ID do vídeo", async () => {
    const r = await admin.from("aulas").update({ titulo: null, canal_nome: null, canal_id: null }).eq("id", aula);
    expect(r.error).toBeNull();
    await admin.from("aulas").update({ titulo: "Aula teste", canal_nome: "Canal", canal_id: "UC" }).eq("id", aula);
  });
  it("recomendação é privada e assistida exige data", async () => {
    const { data: rec, error } = await a.cliente.from("aulas_recomendadas").insert({ assunto_id: assuntoA, aula_id: aula, motivo: "teste", percentual_antes: 30 }).select("id").single();
    expect(error).toBeNull();
    expect((await b.cliente.from("aulas_recomendadas").select("id")).data).toEqual([]);
    expect((await b.cliente.from("aulas_recomendadas").insert({ assunto_id: assuntoA, aula_id: aula, motivo: "x" })).error).not.toBeNull();
    expect((await a.cliente.from("aulas_recomendadas").update({ status: "assistida" }).eq("id", rec!.id)).error).not.toBeNull();
    expect((await a.cliente.from("aulas_recomendadas").update({ status: "assistida", assistida_em: new Date().toISOString(), avaliacao_utilidade: 5 }).eq("id", rec!.id)).error).toBeNull();
  });
  it("aula no plano: atividade de reforço com aula e sem bateria; recusada nos 2 dias antes da prova", async () => {
    const base = { plano_id: planoA, data: hoje, tipo: "reforco_aula", assunto_id: assuntoA, tempo_sugerido_min: 25 };
    expect((await a.cliente.from("atividades").insert({ ...base, aula_id: aula, qtd_questoes: 0 })).error).toBeNull();
    expect((await a.cliente.from("atividades").insert({ ...base, qtd_questoes: 0 })).error).not.toBeNull();
    expect((await a.cliente.from("atividades").insert({ ...base, aula_id: aula, qtd_questoes: 10 })).error).not.toBeNull();
    const r = await a.cliente.from("atividades").insert({ ...base, aula_id: aula, qtd_questoes: 0, data: somarDias(hoje, 29) });
    expect(r.error?.message).toMatch(/dois dias/);
  });
});

describe("mapas mentais e áudios", () => {
  it("mapa é privado e não duplica o mesmo conteúdo", async () => {
    const m = { assunto_id: assuntoA, titulo: "Mapa", conteudo: { titulo: "Mapa" }, content_hash: "h1", baseado_em_erros: 2 };
    expect((await a.cliente.from("mapas_mentais").insert(m)).error).toBeNull();
    expect((await a.cliente.from("mapas_mentais").insert(m)).error).not.toBeNull();
    expect((await b.cliente.from("mapas_mentais").select("id")).data).toEqual([]);
    expect((await b.cliente.from("mapas_mentais").insert({ ...m, content_hash: "h2" })).error).not.toBeNull();
  });
  it("arquivo de áudio: só o servidor envia e só o dono ouve", async () => {
    const { data: au } = await a.cliente.from("audios").insert({ assunto_id: assuntoA, roteiro: {}, content_hash: "a1", status: "gerando" }).select("id").single();
    const path = `${a.id}/${au!.id}.wav`;
    const wav = wavSilencio(0.5);
    expect((await a.cliente.storage.from("audios").upload(path, wav, { contentType: "audio/wav" })).error).not.toBeNull();
    expect((await admin.storage.from("audios").upload(path, wav, { contentType: "audio/wav" })).error).toBeNull();
    expect((await a.cliente.storage.from("audios").createSignedUrl(path, 60)).error).toBeNull();
    expect((await b.cliente.storage.from("audios").createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await b.cliente.from("audios").select("id")).data).toEqual([]);
    expect((await admin.storage.from("audios").upload(`${a.id}/x.txt`, new Uint8Array([1]), { contentType: "text/plain" })).error).not.toBeNull();
    await admin.storage.from("audios").remove([path]);
  });
  it("assuntos de outra pessoa não recebem áudio", async () => {
    expect((await a.cliente.from("audios").insert({ assunto_id: assuntoB, roteiro: {}, content_hash: "a2" })).error).not.toBeNull();
  });
});
