-- Etapa 8: revisões espaçadas, simulados e relatórios semanais.

-- Cada questão do simulado guarda o assunto da pessoa (para a análise por disciplina e assunto)
alter table public.simulado_questoes
  add column assunto_id uuid,
  add constraint simulado_questoes_assunto_fk foreign key (assunto_id, user_id)
    references public.assuntos (id, user_id) on delete set null (assunto_id),
  add constraint simulado_questoes_questao_unica unique (simulado_id, questao_id);

-- Uma resposta por questão em cada simulado (pode ser trocada até finalizar)
create unique index respostas_simulado_questao on public.respostas (simulado_id, questao_id) where simulado_id is not null;

-- Simulado finalizado não muda mais (histórico preservado)
create or replace function public.simulado_finalizado_imutavel()
returns trigger language plpgsql set search_path = '' as $$
declare
  fin timestamptz;
  sid uuid;
begin
  if tg_table_name = 'simulados' then
    if old.finalizado_em is not null then
      raise exception 'Simulado já finalizado não pode ser alterado.';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    sid := old.simulado_id;
  else
    sid := new.simulado_id;
    if tg_op = 'UPDATE' and old.simulado_id is distinct from new.simulado_id and old.simulado_id is not null then
      select finalizado_em into fin from public.simulados where id = old.simulado_id;
      if fin is not null then
        raise exception 'Simulado já finalizado não pode ser alterado.';
      end if;
    end if;
  end if;
  if sid is not null then
    select finalizado_em into fin from public.simulados where id = sid;
    if fin is not null then
      raise exception 'Simulado já finalizado não pode ser alterado.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
create trigger t_simulado_imutavel before update on public.simulados
  for each row execute function public.simulado_finalizado_imutavel();
create trigger t_simulado_resposta_imutavel before insert or update on public.respostas
  for each row execute function public.simulado_finalizado_imutavel();

-- Exclusão direta de respostas/questões de simulado finalizado é bloqueada
-- (a exclusão em cascata do concurso ou da conta continua funcionando)
create or replace function public.simulado_finalizado(p_simulado uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.simulados s where s.id = p_simulado and s.finalizado_em is not null);
$$;
revoke all on function public.simulado_finalizado(uuid) from public, anon;
grant execute on function public.simulado_finalizado(uuid) to authenticated;
create policy "resposta_de_simulado_finalizado" on public.respostas as restrictive for delete to authenticated
  using (simulado_id is null or not public.simulado_finalizado(simulado_id));
create policy "questao_de_simulado_finalizado_ins" on public.simulado_questoes as restrictive for insert to authenticated
  with check (not public.simulado_finalizado(simulado_id));
create policy "questao_de_simulado_finalizado_upd" on public.simulado_questoes as restrictive for update to authenticated
  using (not public.simulado_finalizado(simulado_id));
create policy "questao_de_simulado_finalizado_del" on public.simulado_questoes as restrictive for delete to authenticated
  using (not public.simulado_finalizado(simulado_id));

-- Relatório semanal é gerado uma vez e não é reescrito
create policy "relatorio_sem_alteracao" on public.relatorios_semanais as restrictive for update to authenticated using (false);
