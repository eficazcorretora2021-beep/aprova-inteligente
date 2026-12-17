-- Etapa 10: segurança e otimização.

-- 1) Índices nas chaves estrangeiras usadas em junções, filtros e exclusões em cascata
--    (encontradas por consulta ao catálogo: nenhuma chave estrangeira sem índice na coluna inicial)
create index if not exists analises_incidencia_concurso_id_idx on public.analises_incidencia (concurso_id);
create index if not exists assuntos_parent_id_idx on public.assuntos (parent_id);
create index if not exists atividades_assunto_id_idx on public.atividades (assunto_id);
create index if not exists atividades_aula_id_idx on public.atividades (aula_id);
create index if not exists atividades_origem_atividade_id_idx on public.atividades (origem_atividade_id);
create index if not exists aulas_recomendadas_atividade_aula_id_idx on public.aulas_recomendadas (atividade_aula_id);
create index if not exists aulas_recomendadas_atividade_questoes_id_idx on public.aulas_recomendadas (atividade_questoes_id);
create index if not exists aulas_recomendadas_aula_id_idx on public.aulas_recomendadas (aula_id);
create index if not exists bateria_questoes_questao_id_idx on public.bateria_questoes (questao_id);
create index if not exists concurso_provas_prova_id_idx on public.concurso_provas (prova_id);
create index if not exists concursos_banca_id_idx on public.concursos (banca_id);
create index if not exists diagnosticos_concurso_id_idx on public.diagnosticos (concurso_id);
create index if not exists materiais_assunto_id_idx on public.materiais (assunto_id);
create index if not exists materiais_atividade_id_idx on public.materiais (atividade_id);
create index if not exists planos_plano_anterior_id_idx on public.planos (plano_anterior_id);
create index if not exists provas_banca_id_idx on public.provas (banca_id);
create index if not exists provas_criado_por_idx on public.provas (criado_por);
create index if not exists provas_fonte_id_idx on public.provas (fonte_id);
create index if not exists questao_assuntos_assunto_id_idx on public.questao_assuntos (assunto_id);
create index if not exists questao_assuntos_disciplina_id_idx on public.questao_assuntos (disciplina_id);
create index if not exists questao_reportes_questao_id_idx on public.questao_reportes (questao_id);
create index if not exists questoes_banca_id_idx on public.questoes (banca_id);
create index if not exists questoes_prova_id_idx on public.questoes (prova_id);
create index if not exists respostas_assunto_id_idx on public.respostas (assunto_id);
create index if not exists respostas_atividade_id_idx on public.respostas (atividade_id);
create index if not exists respostas_diagnostico_id_idx on public.respostas (diagnostico_id);
create index if not exists respostas_questao_id_idx on public.respostas (questao_id);
create index if not exists revisoes_assunto_id_idx on public.revisoes (assunto_id);
create index if not exists simulado_questoes_assunto_id_idx on public.simulado_questoes (assunto_id);
create index if not exists simulado_questoes_questao_id_idx on public.simulado_questoes (questao_id);
create index if not exists simulados_concurso_id_idx on public.simulados (concurso_id);
-- Consultas frequentes do painel e dos relatórios
create index if not exists atividades_plano_data_idx on public.atividades (plano_id, data);
create index if not exists respostas_simulado_idx on public.respostas (simulado_id) where simulado_id is not null;
create index if not exists simulados_concurso_finalizado_idx on public.simulados (concurso_id, finalizado_em);
create index if not exists uso_ia_criado_idx on public.uso_ia (created_at);

-- 2) Visitante sem login (anon) não acessa nenhuma tabela: o app só lê dados com sessão.
--    (as políticas de RLS já exigiam login; aqui é uma segunda barreira)
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- 3) Funções de gatilho com privilégio elevado não são chamáveis diretamente pela API
revoke all on function public.questao_prova_mesmo_dono() from public, anon, authenticated;
revoke all on function public.criar_perfil_novo_usuario() from public, anon, authenticated;
create index if not exists cache_ia_expira_idx on public.cache_ia (expira_em) where expira_em is not null;

-- Datas "de hoje" seguem o fuso de Brasília (o servidor usa UTC; depois das 21 h
-- o current_date já seria o dia seguinte).
alter table public.concursos alter column data_inicio set default (now() at time zone 'America/Sao_Paulo')::date;

-- Exclusão de conta (LGPD): questões próprias da pessoa (de provas enviadas por ela)
-- que já foram respondidas impediam apagar a conta. Ao apagar uma questão própria,
-- as respostas, baterias e itens de simulado que a usam vão junto.
-- (Questões do catálogo compartilhado nunca são apagadas por usuários.)
alter table public.respostas drop constraint respostas_questao_id_fkey,
  add constraint respostas_questao_id_fkey foreign key (questao_id) references public.questoes (id) on delete cascade;
alter table public.bateria_questoes drop constraint bateria_questoes_questao_id_fkey,
  add constraint bateria_questoes_questao_id_fkey foreign key (questao_id) references public.questoes (id) on delete cascade;
alter table public.simulado_questoes drop constraint simulado_questoes_questao_id_fkey,
  add constraint simulado_questoes_questao_id_fkey foreign key (questao_id) references public.questoes (id) on delete cascade;
