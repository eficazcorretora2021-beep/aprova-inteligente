-- Etapa 6: banco de questões, baterias, professor IA e recuperação.

-- Questões geradas por IA guardam o modelo e a versão do pedido (rastreabilidade)
alter table public.questoes
  add column modelo_ia text,
  add column prompt_versao text,
  add constraint questoes_ia_identificada check (origem <> 'inedita_ia' or modelo_ia is not null);
create index questoes_catalogo_ia on public.questoes (disciplina_chave, assunto_chave, tipo) where owner_user_id is null;

-- Composição de cada bateria (10 questões por assunto programado)
create table public.bateria_questoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  atividade_id uuid not null,
  questao_id uuid not null references public.questoes (id),
  ordem smallint not null check (ordem between 1 and 10),
  created_at timestamptz not null default now(),
  unique (atividade_id, ordem),
  unique (atividade_id, questao_id),
  foreign key (atividade_id, user_id) references public.atividades (id, user_id) on delete cascade,
  check (public.questao_visivel(questao_id))
);
create index on public.bateria_questoes (user_id);

-- Tipo de erro identificado pelo professor
alter table public.respostas add column tipo_erro text check (char_length(tipo_erro) <= 60);

-- Questões que a pessoa reportou como erradas (deixam de aparecer para ela)
create table public.questao_reportes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  questao_id uuid not null references public.questoes (id) on delete cascade,
  motivo text check (char_length(motivo) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, questao_id),
  check (public.questao_visivel(questao_id))
);

-- Materiais de estudo gerados (explicação do assunto e aula de recuperação)
create table public.materiais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  atividade_id uuid,
  tipo text not null check (tipo in ('explicacao', 'recuperacao')),
  conteudo jsonb not null,
  cache_chave text,
  modelo_ia text,
  created_at timestamptz not null default now(),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade,
  foreign key (atividade_id, user_id) references public.atividades (id, user_id) on delete set null (atividade_id)
);
create index on public.materiais (user_id, assunto_id, tipo);

-- Atividade de recuperação aponta para a atividade que a originou (comparação antes/depois)
alter table public.atividades add column origem_atividade_id uuid,
  add constraint atividades_origem_fk foreign key (origem_atividade_id, user_id) references public.atividades (id, user_id) on delete set null (origem_atividade_id);

do $$
declare t text;
begin
  foreach t in array array['bateria_questoes', 'questao_reportes', 'materiais'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy "dono_seleciona" on public.%I for select to authenticated using (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_insere" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_atualiza" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_exclui" on public.%I for delete to authenticated using (user_id = (select auth.uid()))$p$, t);
  end loop;
end;
$$;
