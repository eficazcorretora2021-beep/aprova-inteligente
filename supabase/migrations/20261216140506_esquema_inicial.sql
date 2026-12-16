-- =====================================================================
-- APROVA INTELIGENTE — Esquema inicial (Etapa 2)
--
-- Princípios:
-- 1. Toda tabela com dados do candidato tem user_id e Row Level Security
--    (RLS): cada usuário só lê e grava as próprias linhas.
-- 2. Tabelas filhas referenciam o pai por (id, user_id). Assim o banco
--    impede que um usuário pendure dados em registros de outro usuário,
--    mesmo conhecendo o id (chaves estrangeiras ignoram RLS).
-- 3. Catálogos compartilhados (bancas, fontes, provas públicas, questões
--    públicas, aulas do YouTube, cache de IA) só são gravados pelo
--    servidor (service_role). Usuários comuns apenas leem, quando cabe.
-- 4. Planejamentos são versionados: recalcular cria nova versão, nunca
--    apaga a anterior.
-- 5. Excluir a conta (auth.users) apaga em cascata todos os dados dela.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------
create type public.nivel_conhecimento as enum ('iniciante', 'basico', 'intermediario', 'avancado');
create type public.status_concurso as enum ('ativo', 'pausado', 'encerrado');
create type public.status_extracao as enum ('pendente', 'processando', 'concluida', 'falhou', 'requer_ocr');
create type public.origem_questao as enum ('oficial', 'adaptada', 'inedita_ia');
create type public.tipo_questao as enum ('multipla_escolha', 'certo_errado');
create type public.status_gabarito as enum ('preliminar', 'definitivo', 'divergente', 'anulada', 'desconhecido');
create type public.status_dominio as enum (
  'nao_iniciado', 'em_aprendizagem', 'em_desenvolvimento',
  'necessita_reforco', 'em_revisao', 'dominio_consistente'
);
create type public.tipo_atividade as enum ('estudo', 'revisao', 'reforco_aula', 'recuperacao', 'simulado', 'revisao_leve', 'descanso');
create type public.status_atividade as enum ('pendente', 'concluida', 'adiada', 'nao_realizada');
create type public.status_revisao as enum ('agendada', 'concluida', 'atrasada', 'cancelada');
create type public.status_aula as enum ('recomendada', 'agendada', 'assistida', 'descartada');
create type public.tipo_simulado as enum ('disciplina', 'assunto', 'conjunto', 'completo');
create type public.status_geracao as enum ('pendente', 'gerando', 'pronto', 'falhou', 'indisponivel');

-- ---------------------------------------------------------------------
-- Funções utilitárias
-- ---------------------------------------------------------------------
create or replace function public.tocar_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Perfil do candidato (1:1 com auth.users)
-- ---------------------------------------------------------------------
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text check (char_length(nome) <= 120),
  aceitou_termos_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.criar_perfil_novo_usuario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 120));
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- ---------------------------------------------------------------------
-- Catálogos compartilhados (somente leitura para usuários)
-- ---------------------------------------------------------------------
create table public.bancas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  sigla text not null unique,
  site_oficial text,
  created_at timestamptz not null default now()
);

create table public.fontes (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  dominio text not null,
  tipo text not null check (tipo in ('site_banca', 'site_orgao', 'diario_oficial', 'repositorio_publico', 'envio_usuario', 'outro')),
  confiabilidade smallint not null check (confiabilidade between 1 and 5),
  consultado_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.provas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  orgao text,
  cargo text,
  banca_id uuid references public.bancas (id),
  ano smallint check (ano between 1950 and 2100),
  fonte_id uuid references public.fontes (id),
  tem_gabarito boolean not null default false,
  confiabilidade smallint not null default 3 check (confiabilidade between 1 and 5),
  reproducao_autorizada boolean not null default false,
  observacoes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Concursos do candidato
-- ---------------------------------------------------------------------
create table public.concursos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 200),
  orgao text check (char_length(orgao) <= 200),
  estado char(2),
  municipio text check (char_length(municipio) <= 120),
  cargo text not null check (char_length(cargo) between 1 and 200),
  banca_id uuid references public.bancas (id),
  banca_nome text check (char_length(banca_nome) <= 120),
  numero_edital text check (char_length(numero_edital) <= 60),
  data_publicacao_edital date,
  data_prova date,
  data_prova_confirmada boolean not null default false,
  link_edital text check (link_edital is null or link_edital ~* '^https?://'),
  horas_por_dia numeric(4,2) not null check (horas_por_dia > 0 and horas_por_dia <= 16),
  dias_semana smallint[] not null default '{1,2,3,4,5}'
    check (cardinality(dias_semana) between 1 and 7 and dias_semana <@ '{0,1,2,3,4,5,6}'::smallint[]),
  horario_preferencial text check (horario_preferencial in ('manha', 'tarde', 'noite', 'madrugada', 'variavel')),
  nivel_inicial public.nivel_conhecimento not null default 'iniciante',
  ja_estudou boolean not null default false,
  data_inicio date not null default current_date,
  status public.status_concurso not null default 'ativo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (data_prova is null or data_prova >= data_inicio)
);
create index on public.concursos (user_id);

create table public.editais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  storage_path text not null,
  nome_arquivo text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  tamanho_bytes integer not null check (tamanho_bytes > 0),
  paginas integer,
  texto_extraido text,
  estrutura_extraida jsonb,
  status_extracao public.status_extracao not null default 'pendente',
  erro_extracao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (concurso_id, sha256),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.editais (user_id);

-- Árvore do conteúdo programático
create table public.disciplinas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  nome text not null check (char_length(nome) between 1 and 200),
  peso numeric(5,2) check (peso is null or peso >= 0),
  qtd_questoes_prevista integer check (qtd_questoes_prevista is null or qtd_questoes_prevista >= 0),
  eliminatoria boolean not null default false,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (concurso_id, nome),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.disciplinas (user_id);

-- Assuntos e subassuntos na mesma tabela (parent_id nulo = assunto)
create table public.assuntos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  disciplina_id uuid not null,
  parent_id uuid,
  nome text not null check (char_length(nome) between 1 and 300),
  chave text not null, -- nome normalizado, usado para casar com questões e caches compartilhados
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (disciplina_id, user_id) references public.disciplinas (id, user_id) on delete cascade,
  foreign key (parent_id, user_id) references public.assuntos (id, user_id) on delete cascade,
  check (parent_id is null or parent_id <> id)
);
create index on public.assuntos (user_id);
create index on public.assuntos (disciplina_id);

-- Provas anteriores ligadas a um concurso do candidato
create table public.concurso_provas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  prova_id uuid not null references public.provas (id),
  relevancia smallint not null check (relevancia between 1 and 5),
  motivo text,
  mesma_banca boolean not null default false,
  created_at timestamptz not null default now(),
  unique (concurso_id, prova_id),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.concurso_provas (user_id);

-- ---------------------------------------------------------------------
-- Banco de questões
-- owner_user_id nulo = questão do catálogo compartilhado (gravada só pelo
-- servidor). Preenchido = questão privada do usuário.
-- ---------------------------------------------------------------------
create table public.questoes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users (id) on delete cascade,
  origem public.origem_questao not null,
  prova_id uuid references public.provas (id),
  banca_id uuid references public.bancas (id),
  disciplina_chave text not null,
  assunto_chave text not null,
  subassunto_chave text,
  tipo public.tipo_questao not null,
  enunciado text not null,
  alternativas jsonb, -- [{"letra":"A","texto":"..."}]
  gabarito text,
  gabarito_status public.status_gabarito not null default 'desconhecido',
  gabarito_observacao text,
  comentario text,
  dificuldade smallint check (dificuldade between 1 and 5),
  ano smallint,
  numero_na_prova integer,
  content_hash text not null,
  created_at timestamptz not null default now(),
  -- questão oficial precisa ter prova de origem identificada
  check (origem <> 'oficial' or prova_id is not null),
  check (tipo <> 'multipla_escolha' or jsonb_typeof(alternativas) = 'array'),
  check (tipo <> 'certo_errado' or gabarito is null or gabarito in ('C', 'E'))
);
create unique index questoes_hash_unico on public.questoes (coalesce(owner_user_id, '00000000-0000-0000-0000-000000000000'::uuid), content_hash);
create index on public.questoes (assunto_chave);
create index on public.questoes (owner_user_id);

-- Garante que o usuário só use questões públicas ou próprias
create or replace function public.questao_visivel(qid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.questoes q
    where q.id = qid and (q.owner_user_id is null or q.owner_user_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------------------
-- Planejamento (versionado)
-- ---------------------------------------------------------------------
create table public.planos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  versao integer not null check (versao >= 1),
  ativo boolean not null default true,
  plano_anterior_id uuid,
  motivo text,
  parametros jsonb not null default '{}'::jsonb,
  avisos jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (concurso_id, versao),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade,
  foreign key (plano_anterior_id, user_id) references public.planos (id, user_id)
);
create unique index planos_um_ativo on public.planos (concurso_id) where ativo;
create index on public.planos (user_id);

-- Aulas do YouTube (cache compartilhado de metadados públicos)
create table public.aulas (
  id uuid primary key default gen_random_uuid(),
  youtube_video_id text not null unique,
  titulo text not null,
  canal_nome text not null,
  canal_id text not null,
  professor text, -- só quando identificado, nunca inventado
  duracao_segundos integer,
  publicado_em timestamptz,
  url text not null,
  gratuita boolean not null default true,
  assunto_chave text,
  termo_busca text,
  verificado_em timestamptz not null default now(),
  disponivel boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.aulas (assunto_chave);

create table public.atividades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  plano_id uuid not null,
  data date not null,
  ordem integer not null default 0,
  tipo public.tipo_atividade not null,
  assunto_id uuid,
  objetivo text,
  tempo_sugerido_min integer check (tempo_sugerido_min is null or tempo_sugerido_min between 0 and 960),
  qtd_questoes integer not null default 0 check (qtd_questoes >= 0),
  aula_id uuid references public.aulas (id),
  status public.status_atividade not null default 'pendente',
  concluida_em timestamptz,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (plano_id, user_id) references public.planos (id, user_id) on delete cascade,
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade,
  -- Regra obrigatória: atividade de estudo de um assunto tem bateria de exatamente 10 questões
  check (tipo not in ('estudo', 'recuperacao') or (assunto_id is not null and qtd_questoes = 10)),
  -- Revisão leve e descanso nunca têm bateria intensiva
  check (tipo not in ('revisao_leve', 'descanso') or qtd_questoes = 0)
);
create index on public.atividades (user_id, data);
create index on public.atividades (plano_id);

-- ---------------------------------------------------------------------
-- Diagnóstico, respostas e desempenho
-- ---------------------------------------------------------------------
create table public.diagnosticos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  iniciado_em timestamptz not null default now(),
  concluido_em timestamptz,
  resultado jsonb,
  unique (id, user_id),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.diagnosticos (user_id);

create table public.simulados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  tipo public.tipo_simulado not null,
  configuracao jsonb not null default '{}'::jsonb,
  distribuicao_estimada boolean not null default false,
  iniciado_em timestamptz not null default now(),
  finalizado_em timestamptz,
  tempo_total_segundos integer,
  acertos integer,
  erros integer,
  pontuacao numeric(8,2),
  analise jsonb,
  unique (id, user_id),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create index on public.simulados (user_id);

create table public.simulado_questoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  simulado_id uuid not null,
  questao_id uuid not null references public.questoes (id),
  ordem integer not null,
  unique (simulado_id, ordem),
  foreign key (simulado_id, user_id) references public.simulados (id, user_id) on delete cascade,
  check (public.questao_visivel(questao_id))
);
create index on public.simulado_questoes (user_id);

create table public.respostas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  questao_id uuid not null references public.questoes (id),
  assunto_id uuid,
  atividade_id uuid,
  diagnostico_id uuid,
  simulado_id uuid,
  resposta text not null,
  correta boolean not null,
  tempo_segundos integer check (tempo_segundos is null or tempo_segundos >= 0),
  tentativa smallint not null default 1 check (tentativa >= 1),
  confianca smallint check (confianca between 1 and 5),
  respondida_em timestamptz not null default now(),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade,
  foreign key (atividade_id, user_id) references public.atividades (id, user_id) on delete set null (atividade_id),
  foreign key (diagnostico_id, user_id) references public.diagnosticos (id, user_id) on delete set null (diagnostico_id),
  foreign key (simulado_id, user_id) references public.simulados (id, user_id) on delete cascade,
  check (public.questao_visivel(questao_id))
);
create index on public.respostas (user_id, assunto_id, respondida_em);

create table public.desempenho_assuntos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  total_respondidas integer not null default 0,
  total_acertos integer not null default 0,
  sessoes integer not null default 0,
  tempo_medio_segundos numeric(8,2),
  status public.status_dominio not null default 'nao_iniciado',
  confianca_baixa boolean not null default true,
  atualizado_em timestamptz not null default now(),
  unique (assunto_id),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade,
  check (total_acertos between 0 and total_respondidas)
);
create index on public.desempenho_assuntos (user_id);

create table public.revisoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  agendada_para date not null,
  intervalo_dias integer not null check (intervalo_dias >= 1),
  numero_revisao integer not null default 1,
  status public.status_revisao not null default 'agendada',
  resultado_percentual numeric(5,2),
  created_at timestamptz not null default now(),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade
);
create index on public.revisoes (user_id, agendada_para);

-- ---------------------------------------------------------------------
-- Reforço: aulas recomendadas, mapas mentais e áudios
-- ---------------------------------------------------------------------
create table public.aulas_recomendadas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  aula_id uuid not null references public.aulas (id),
  motivo text not null,
  nivel text check (nivel in ('iniciante', 'intermediario', 'avancado')),
  status public.status_aula not null default 'recomendada',
  assistida_em timestamptz,
  avaliacao_utilidade smallint check (avaliacao_utilidade between 1 and 5),
  percentual_antes numeric(5,2),
  percentual_depois numeric(5,2),
  created_at timestamptz not null default now(),
  unique (assunto_id, aula_id),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade
);
create index on public.aulas_recomendadas (user_id);

create table public.mapas_mentais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  titulo text not null,
  conteudo jsonb not null,
  content_hash text not null,
  created_at timestamptz not null default now(),
  unique (assunto_id, content_hash),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade
);
create index on public.mapas_mentais (user_id);

create table public.audios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  assunto_id uuid not null,
  roteiro jsonb not null,
  storage_path text,
  provedor text,
  duracao_segundos integer,
  content_hash text not null,
  status public.status_geracao not null default 'pendente',
  erro text,
  created_at timestamptz not null default now(),
  unique (assunto_id, content_hash),
  foreign key (assunto_id, user_id) references public.assuntos (id, user_id) on delete cascade
);
create index on public.audios (user_id);

-- ---------------------------------------------------------------------
-- Relatórios
-- ---------------------------------------------------------------------
create table public.relatorios_semanais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  concurso_id uuid not null,
  semana_inicio date not null,
  semana_fim date not null,
  dados jsonb not null,
  created_at timestamptz not null default now(),
  unique (concurso_id, semana_inicio),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade,
  check (semana_fim = semana_inicio + 6)
);
create index on public.relatorios_semanais (user_id);

-- ---------------------------------------------------------------------
-- Consumo de IA, cache e limites
-- ---------------------------------------------------------------------
create table public.uso_ia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  operacao text not null,
  provedor text not null,
  modelo text,
  tokens_entrada integer,
  tokens_saida integer,
  custo_estimado_usd numeric(12,6), -- nulo quando o provedor não informa
  reaproveitado_cache boolean not null default false,
  duracao_ms integer,
  erro text,
  created_at timestamptz not null default now()
);
create index on public.uso_ia (user_id, created_at);

create table public.cache_ia (
  chave text primary key, -- hash sha256 de (operacao + modelo + entrada normalizada)
  operacao text not null,
  modelo text,
  resultado jsonb not null,
  acessos integer not null default 0,
  created_at timestamptz not null default now(),
  expira_em timestamptz
);

create table public.limites_uso (
  user_id uuid primary key references auth.users (id) on delete cascade,
  max_chamadas_dia integer not null default 200 check (max_chamadas_dia >= 0),
  max_custo_mes_usd numeric(10,2) not null default 2.00 check (max_custo_mes_usd >= 0),
  updated_at timestamptz not null default now()
);

-- Registro de operações relevantes (auditoria do próprio usuário)
create table public.registro_operacoes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  acao text not null,
  entidade text,
  entidade_id uuid,
  detalhes jsonb,
  created_at timestamptz not null default now()
);
create index on public.registro_operacoes (user_id, created_at);

-- ---------------------------------------------------------------------
-- Gatilhos de updated_at
-- ---------------------------------------------------------------------
create trigger t_perfis_updated before update on public.perfis for each row execute function public.tocar_updated_at();
create trigger t_concursos_updated before update on public.concursos for each row execute function public.tocar_updated_at();
create trigger t_editais_updated before update on public.editais for each row execute function public.tocar_updated_at();
create trigger t_atividades_updated before update on public.atividades for each row execute function public.tocar_updated_at();
create trigger t_limites_updated before update on public.limites_uso for each row execute function public.tocar_updated_at();

-- Planos não podem ter os parâmetros reescritos: histórico preservado
create or replace function public.proteger_historico_plano()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parametros is distinct from old.parametros
     or new.versao <> old.versao
     or new.concurso_id <> old.concurso_id
     or new.created_at <> old.created_at then
    raise exception 'Planos são históricos: crie uma nova versão em vez de alterar esta.';
  end if;
  return new;
end;
$$;
create trigger t_planos_historico before update on public.planos for each row execute function public.proteger_historico_plano();

-- =====================================================================
-- SEGURANÇA: Row Level Security
-- =====================================================================
-- Ninguém anônimo acessa nada.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.questao_visivel(uuid) to authenticated;

-- Tabelas do usuário: CRUD apenas nas próprias linhas
do $$
declare
  t text;
begin
  foreach t in array array[
    'concursos', 'editais', 'disciplinas', 'assuntos', 'concurso_provas',
    'planos', 'atividades', 'diagnosticos', 'simulados', 'simulado_questoes',
    'respostas', 'desempenho_assuntos', 'revisoes', 'aulas_recomendadas',
    'mapas_mentais', 'audios', 'relatorios_semanais'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy "dono_seleciona" on public.%I for select to authenticated using (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_insere" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_atualiza" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "dono_exclui" on public.%I for delete to authenticated using (user_id = (select auth.uid()))$p$, t);
  end loop;
end;
$$;

-- Planos: sem exclusão pelo usuário (histórico)
drop policy "dono_exclui" on public.planos;

-- Perfil
alter table public.perfis enable row level security;
alter table public.perfis force row level security;
create policy "dono_seleciona" on public.perfis for select to authenticated using (id = (select auth.uid()));
create policy "dono_atualiza" on public.perfis for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Catálogos compartilhados: leitura para autenticados, escrita só servidor
do $$
declare
  t text;
begin
  foreach t in array array['bancas', 'fontes', 'provas', 'aulas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy "autenticado_le" on public.%I for select to authenticated using (true)$p$, t);
  end loop;
end;
$$;

-- Questões: lê públicas e as próprias; grava só as próprias (não oficiais)
alter table public.questoes enable row level security;
alter table public.questoes force row level security;
create policy "le_publicas_ou_proprias" on public.questoes for select to authenticated
  using (owner_user_id is null or owner_user_id = (select auth.uid()));
create policy "insere_proprias" on public.questoes for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and origem <> 'oficial');
create policy "atualiza_proprias" on public.questoes for update to authenticated
  using (owner_user_id = (select auth.uid())) with check (owner_user_id = (select auth.uid()) and origem <> 'oficial');
create policy "exclui_proprias" on public.questoes for delete to authenticated
  using (owner_user_id = (select auth.uid()));

-- Consumo de IA: usuário só lê o próprio; gravação só pelo servidor
alter table public.uso_ia enable row level security;
alter table public.uso_ia force row level security;
create policy "dono_le" on public.uso_ia for select to authenticated using (user_id = (select auth.uid()));

alter table public.limites_uso enable row level security;
alter table public.limites_uso force row level security;
create policy "dono_le" on public.limites_uso for select to authenticated using (user_id = (select auth.uid()));

-- Cache de IA: acesso exclusivo do servidor
alter table public.cache_ia enable row level security;
alter table public.cache_ia force row level security;

-- Registro de operações: usuário lê e acrescenta o próprio, nunca altera
alter table public.registro_operacoes enable row level security;
alter table public.registro_operacoes force row level security;
create policy "dono_le" on public.registro_operacoes for select to authenticated using (user_id = (select auth.uid()));
create policy "dono_insere" on public.registro_operacoes for insert to authenticated with check (user_id = (select auth.uid()));
revoke update, delete on public.registro_operacoes from authenticated;
