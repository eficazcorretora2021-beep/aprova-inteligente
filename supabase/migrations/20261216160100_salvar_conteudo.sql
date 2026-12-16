-- Etapa 3: salvar a árvore do conteúdo programático preservando ids
-- (e portanto o histórico de desempenho) dos assuntos que continuam.

alter table public.disciplinas add column chave text;
update public.disciplinas set chave = lower(nome) where chave is null;
alter table public.disciplinas alter column chave set not null;
alter table public.disciplinas drop constraint disciplinas_concurso_id_nome_key;
alter table public.disciplinas add constraint disciplinas_concurso_chave_key unique (concurso_id, chave);

create or replace function public.salvar_conteudo_programatico(p_concurso uuid, p_arvore jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_disc jsonb;
  v_ass jsonb;
  v_sub jsonb;
  v_disc_id uuid;
  v_ass_id uuid;
  v_sub_id uuid;
  v_discs_mantidas uuid[] := '{}';
  v_ass_mantidos uuid[] := '{}';
  v_i int;
  v_j int;
  v_k int;
begin
  if not exists (select 1 from public.concursos where id = p_concurso) then
    raise exception 'Concurso não encontrado.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_arvore) <> 'array' or jsonb_array_length(p_arvore) > 60 then
    raise exception 'Estrutura inválida.' using errcode = '22023';
  end if;

  v_i := 0;
  for v_disc in select * from jsonb_array_elements(p_arvore) loop
    v_i := v_i + 1;
    select id into v_disc_id from public.disciplinas
      where concurso_id = p_concurso and chave = v_disc ->> 'chave';
    if v_disc_id is null then
      insert into public.disciplinas (concurso_id, nome, chave, peso, qtd_questoes_prevista, ordem, origem)
      values (p_concurso, v_disc ->> 'nome', v_disc ->> 'chave', (v_disc ->> 'peso')::numeric,
              (v_disc ->> 'qtd_questoes')::int, v_i, coalesce(v_disc ->> 'origem', 'edital'))
      returning id into v_disc_id;
    else
      update public.disciplinas
        set nome = v_disc ->> 'nome', peso = (v_disc ->> 'peso')::numeric,
            qtd_questoes_prevista = (v_disc ->> 'qtd_questoes')::int, ordem = v_i
        where id = v_disc_id;
    end if;
    v_discs_mantidas := v_discs_mantidas || v_disc_id;

    v_j := 0;
    for v_ass in select * from jsonb_array_elements(coalesce(v_disc -> 'assuntos', '[]'::jsonb)) loop
      v_j := v_j + 1;
      v_ass_id := null;
      select id into v_ass_id from public.assuntos
        where disciplina_id = v_disc_id and parent_id is null and chave = v_ass ->> 'chave';
      if v_ass_id is null then
        insert into public.assuntos (disciplina_id, nome, chave, ordem, origem)
        values (v_disc_id, v_ass ->> 'nome', v_ass ->> 'chave', v_j, coalesce(v_ass ->> 'origem', 'edital'))
        returning id into v_ass_id;
      else
        update public.assuntos set nome = v_ass ->> 'nome', ordem = v_j where id = v_ass_id;
      end if;
      v_ass_mantidos := v_ass_mantidos || v_ass_id;

      v_k := 0;
      for v_sub in select * from jsonb_array_elements(coalesce(v_ass -> 'subassuntos', '[]'::jsonb)) loop
        v_k := v_k + 1;
        v_sub_id := null;
        select id into v_sub_id from public.assuntos
          where disciplina_id = v_disc_id and parent_id = v_ass_id and chave = v_sub ->> 'chave';
        if v_sub_id is null then
          insert into public.assuntos (disciplina_id, parent_id, nome, chave, ordem, origem)
          values (v_disc_id, v_ass_id, v_sub ->> 'nome', v_sub ->> 'chave', v_k, coalesce(v_sub ->> 'origem', 'edital'))
          returning id into v_sub_id;
        else
          update public.assuntos set nome = v_sub ->> 'nome', ordem = v_k where id = v_sub_id;
        end if;
        v_ass_mantidos := v_ass_mantidos || v_sub_id;
      end loop;
    end loop;
  end loop;

  delete from public.assuntos a
    using public.disciplinas d
    where a.disciplina_id = d.id and d.concurso_id = p_concurso and not (a.id = any (v_ass_mantidos));
  delete from public.disciplinas where concurso_id = p_concurso and not (id = any (v_discs_mantidas));

  insert into public.registro_operacoes (acao, entidade, entidade_id, detalhes)
  values ('conteudo_programatico_salvo', 'concursos', p_concurso,
          jsonb_build_object('disciplinas', jsonb_array_length(p_arvore)));
end;
$$;

revoke execute on function public.salvar_conteudo_programatico(uuid, jsonb) from public, anon;
grant execute on function public.salvar_conteudo_programatico(uuid, jsonb) to authenticated;
