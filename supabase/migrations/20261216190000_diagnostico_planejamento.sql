-- Etapa 5: diagnóstico inicial e planejamento.

-- Diagnóstico: autoavaliação por disciplina e lista de questões sorteadas
alter table public.diagnosticos
  add column autoavaliacao jsonb not null default '{}'::jsonb, -- {"<disciplina_id>": "basico"}
  add column questoes jsonb not null default '[]'::jsonb;      -- ["<questao_id>", ...]

-- Atividades: fase do plano regressivo e próxima revisão prevista
alter table public.atividades
  add column fase text check (fase in ('base', 'aprofundamento', 'intensiva', 'reta_final', 'revisao_leve', 'vespera')),
  add column proxima_revisao date;

-- Última barreira das regras do plano regressivo (o algoritmo é a primeira):
-- nada no dia da prova ou depois; nos 2 dias anteriores, só revisão leve ou descanso.
create or replace function public.atividade_respeita_prova()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_prova date;
begin
  select c.data_prova into v_prova
  from public.planos p join public.concursos c on c.id = p.concurso_id
  where p.id = new.plano_id;
  if v_prova is null then
    return new;
  end if;
  if new.data >= v_prova then
    raise exception 'Não é possível programar atividades no dia da prova ou depois dele.';
  end if;
  if new.data >= v_prova - 2 and new.tipo not in ('revisao_leve', 'descanso') then
    raise exception 'Os dois dias anteriores à prova são reservados para revisão leve e descanso.';
  end if;
  if new.proxima_revisao is not null and new.proxima_revisao >= v_prova then
    raise exception 'Revisão não pode ser agendada para depois da prova.';
  end if;
  return new;
end;
$$;
create trigger t_atividades_prova before insert or update of data, tipo, proxima_revisao on public.atividades
  for each row execute function public.atividade_respeita_prova();

-- Cria uma nova versão do plano numa única transação (com RLS do usuário):
-- desativa a versão anterior (que continua no histórico) e grava as atividades.
create or replace function public.criar_plano(
  p_concurso uuid,
  p_parametros jsonb,
  p_avisos jsonb,
  p_motivo text,
  p_atividades jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_anterior public.planos%rowtype;
  v_novo uuid;
begin
  if not exists (select 1 from public.concursos where id = p_concurso) then
    raise exception 'Concurso não encontrado.';
  end if;
  select * into v_anterior from public.planos where concurso_id = p_concurso and ativo for update;
  if found then
    update public.planos set ativo = false where id = v_anterior.id;
  end if;
  insert into public.planos (concurso_id, versao, ativo, plano_anterior_id, motivo, parametros, avisos)
  values (
    p_concurso,
    coalesce((select max(versao) from public.planos where concurso_id = p_concurso), 0) + 1,
    true,
    v_anterior.id,
    left(p_motivo, 300),
    p_parametros,
    p_avisos
  )
  returning id into v_novo;

  insert into public.atividades (plano_id, data, ordem, tipo, assunto_id, objetivo, tempo_sugerido_min, qtd_questoes, fase, proxima_revisao)
  select v_novo, (a->>'data')::date, (a->>'ordem')::int, (a->>'tipo')::public.tipo_atividade,
         nullif(a->>'assuntoId', '')::uuid, a->>'objetivo', (a->>'tempoMin')::int, (a->>'qtdQuestoes')::int,
         a->>'fase', nullif(a->>'proximaRevisao', '')::date
  from jsonb_array_elements(p_atividades) a;

  insert into public.registro_operacoes (acao, entidade, entidade_id, detalhes)
  values ('plano_gerado', 'planos', v_novo,
          jsonb_build_object('concurso_id', p_concurso, 'motivo', p_motivo, 'atividades', jsonb_array_length(p_atividades)));
  return v_novo;
end;
$$;
revoke execute on function public.criar_plano(uuid, jsonb, jsonb, text, jsonb) from public, anon;
grant execute on function public.criar_plano(uuid, jsonb, jsonb, text, jsonb) to authenticated;
