-- Etapa 3: armazenamento privado dos editais em PDF.
-- Cada arquivo fica em editais/<user_id>/<concurso_id>/<sha256>.pdf e só o dono acessa.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('editais', 'editais', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "editais_dono_le" on storage.objects for select to authenticated
  using (bucket_id = 'editais' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "editais_dono_envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'editais' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "editais_dono_exclui" on storage.objects for delete to authenticated
  using (bucket_id = 'editais' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Data da prova encontrada no edital fica registrada para conferência
alter table public.concursos
  add column data_prova_origem text check (data_prova_origem in ('usuario', 'edital')),
  add column data_prova_trecho text check (char_length(data_prova_trecho) <= 500);

-- Origem dos assuntos: lido do edital ou incluído pelo candidato
alter table public.disciplinas add column origem text not null default 'edital' check (origem in ('edital', 'usuario'));
alter table public.assuntos add column origem text not null default 'edital' check (origem in ('edital', 'usuario'));

-- Remover um assunto do edital não apaga o histórico de respostas
alter table public.respostas drop constraint respostas_assunto_id_user_id_fkey;
alter table public.respostas
  add constraint respostas_assunto_id_user_id_fkey foreign key (assunto_id, user_id)
  references public.assuntos (id, user_id) on delete set null (assunto_id);
