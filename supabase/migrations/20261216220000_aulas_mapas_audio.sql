-- Etapa 7: aulas do YouTube, mapas mentais e áudio com duas vozes.

-- Dados vindos da API do YouTube só podem ficar guardados por até 30 dias sem
-- atualização (Políticas para desenvolvedores do YouTube). Depois disso o
-- servidor atualiza ou apaga título, canal, duração e data; fica só o ID do vídeo.
alter table public.aulas
  alter column titulo drop not null,
  alter column canal_nome drop not null,
  alter column canal_id drop not null,
  add column incorporavel boolean,
  add column nivel_indicado text check (nivel_indicado in ('iniciante', 'intermediario', 'avancado'));

-- Pesquisas no YouTube reaproveitadas por 30 dias (só IDs de vídeos; nenhum dado pessoal).
-- Gravadas e lidas só pelo servidor.
create table public.pesquisas_youtube (
  chave text primary key,
  consulta text not null,
  video_ids text[] not null,
  created_at timestamptz not null default now()
);
alter table public.pesquisas_youtube enable row level security;
alter table public.pesquisas_youtube force row level security;

-- Recomendações ligadas ao plano e à bateria de 10 questões depois da aula
alter table public.aulas_recomendadas
  add column atividade_aula_id uuid,
  add column atividade_questoes_id uuid,
  add column verificada_em timestamptz,
  add constraint aulas_rec_atividade_aula_fk foreign key (atividade_aula_id, user_id)
    references public.atividades (id, user_id) on delete set null (atividade_aula_id),
  add constraint aulas_rec_atividade_questoes_fk foreign key (atividade_questoes_id, user_id)
    references public.atividades (id, user_id) on delete set null (atividade_questoes_id),
  add constraint aulas_rec_assistida check (status <> 'assistida' or assistida_em is not null);

-- Atividade de aula aponta para a aula recomendada
alter table public.atividades add constraint atividades_aula_reforco
  check (tipo <> 'reforco_aula' or (aula_id is not null and assunto_id is not null and qtd_questoes = 0));

-- Mapas e áudios: modelo usado e base nos erros reais
alter table public.mapas_mentais
  add column modelo_ia text,
  add column baseado_em_erros integer not null default 0 check (baseado_em_erros >= 0);
alter table public.audios
  add column modelo_ia text,
  add column modelo_voz text,
  add column tamanho_bytes integer check (tamanho_bytes is null or tamanho_bytes >= 0);

-- Arquivos de áudio privados: audios/<user_id>/<audio_id>.wav; só o dono lê.
-- O envio é feito pelo servidor (chave secreta).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audios', 'audios', false, 15728640, array['audio/wav', 'audio/x-wav'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "audios_dono_le" on storage.objects for select to authenticated
  using (bucket_id = 'audios' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "audios_dono_exclui" on storage.objects for delete to authenticated
  using (bucket_id = 'audios' and (storage.foldername(name))[1] = (select auth.uid())::text);
