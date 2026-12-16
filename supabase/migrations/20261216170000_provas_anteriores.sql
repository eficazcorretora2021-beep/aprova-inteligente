-- Etapa 4: provas anteriores, questões extraídas e análise de incidência.

-- Bucket privado para PDFs de provas e gabaritos enviados pelo candidato
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provas', 'provas', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false;

create policy "provas_dono_le" on storage.objects for select to authenticated
  using (bucket_id = 'provas' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "provas_dono_envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'provas' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "provas_dono_exclui" on storage.objects for delete to authenticated
  using (bucket_id = 'provas' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Catálogo de provas: metadados extras
alter table public.provas
  add column banca_nome text,
  add column area text,
  add column criado_por uuid references auth.users (id) on delete set null;

-- Vínculo prova ↔ concurso do candidato
create type public.status_prova_concurso as enum ('candidata', 'confirmada', 'descartada');
-- Os dados que o candidato informa ficam no vínculo privado dele, não no catálogo
-- compartilhado (o catálogo só recebe resultados de busca, gravados pelo servidor).
alter table public.concurso_provas alter column prova_id drop not null;
alter table public.concurso_provas
  add column nome text check (char_length(nome) <= 200),
  add column ano smallint check (ano between 1950 and 2100),
  add column banca_nome text check (char_length(banca_nome) <= 120),
  add column orgao text check (char_length(orgao) <= 200),
  add column cargo text check (char_length(cargo) <= 200),
  add column link text check (link is null or link ~* '^https?://'),
  add column status public.status_prova_concurso not null default 'candidata',
  add column origem text not null default 'envio_usuario' check (origem in ('busca', 'envio_usuario')),
  add column mesmo_cargo boolean not null default false,
  add column mesmo_orgao boolean not null default false,
  add column mesma_area boolean not null default false,
  add column updated_at timestamptz not null default now(),
  add constraint concurso_provas_id_user_key unique (id, user_id);
create trigger t_concurso_provas_updated before update on public.concurso_provas
  for each row execute function public.tocar_updated_at();

-- Arquivos de prova e gabarito (privados)
create table public.prova_arquivos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_prova_id uuid not null,
  tipo text not null check (tipo in ('prova', 'gabarito_preliminar', 'gabarito_definitivo')),
  storage_path text not null,
  nome_arquivo text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  paginas integer,
  status_extracao public.status_extracao not null default 'pendente',
  erro_extracao text,
  gabarito jsonb, -- {"1":"A","2":"ANULADA"} quando o arquivo é gabarito
  questoes_extraidas integer,
  created_at timestamptz not null default now(),
  unique (concurso_prova_id, tipo),
  foreign key (concurso_prova_id, user_id) references public.concurso_provas (id, user_id) on delete cascade
);
create index on public.prova_arquivos (user_id);

-- Classificação de cada questão em um assunto do edital do candidato
create table public.questao_assuntos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  questao_id uuid not null references public.questoes (id) on delete cascade,
  concurso_id uuid not null,
  disciplina_id uuid,
  assunto_id uuid,
  metodo text not null check (metodo in ('regras', 'usuario', 'ia')),
  confianca numeric(4,3) check (confianca between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (questao_id, concurso_id),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade,
  foreign key (disciplina_id, user_id) references public.disciplinas (id, user_id) on delete set null (disciplina_id),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete set null (assunto_id),
  check (public.questao_visivel(questao_id))
);
create index on public.questao_assuntos (user_id);
create index on public.questao_assuntos (concurso_id);
create trigger t_questao_assuntos_updated before update on public.questao_assuntos
  for each row execute function public.tocar_updated_at();

-- Questão pertence à prova vinculada (para apagar junto quando o candidato remove a prova)
alter table public.questoes add column concurso_prova_id uuid references public.concurso_provas (id) on delete cascade;
create index on public.questoes (concurso_prova_id);
-- Questão oficial precisa de origem identificada: prova do catálogo ou prova enviada pelo candidato
alter table public.questoes drop constraint questoes_check;
alter table public.questoes add constraint questoes_oficial_com_origem
  check (origem <> 'oficial' or prova_id is not null or concurso_prova_id is not null);
-- Questão privada ligada a prova precisa ser do mesmo dono da prova
create or replace function public.questao_prova_mesmo_dono()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.concurso_prova_id is not null and not exists (
    select 1 from public.concurso_provas cp where cp.id = new.concurso_prova_id and cp.user_id = new.owner_user_id
  ) then
    raise exception 'Prova não pertence ao dono da questão.';
  end if;
  return new;
end;
$$;
create trigger t_questoes_prova_dono before insert or update on public.questoes
  for each row execute function public.questao_prova_mesmo_dono();

-- Análises de incidência (histórico de cálculos)
create table public.analises_incidencia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  calculada_em timestamptz not null default now(),
  total_provas integer not null,
  total_questoes integer not null,
  confianca text not null check (confianca in ('alta', 'media', 'baixa', 'sem_dados')),
  resultado jsonb not null,
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.analises_incidencia (user_id, concurso_id, calculada_em desc);

do $$
declare t text;
begin
  foreach t in array array['prova_arquivos', 'questao_assuntos', 'analises_incidencia'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy "dono_seleciona" on public.%I for select to authenticated using (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_insere" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_atualiza" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_exclui" on public.%I for delete to authenticated using (user_id = (select auth.uid()))$p$, t);
  end loop;
end;
$$;
