/** Tabelas com dados da pessoa (coluna do dono). Catálogos compartilhados ficam de fora. */
export const TABELAS_PESSOAIS: [string, string][] = [
  ["perfis", "id"], ["concursos", "user_id"], ["editais", "user_id"], ["disciplinas", "user_id"], ["assuntos", "user_id"],
  ["concurso_provas", "user_id"], ["prova_arquivos", "user_id"], ["questoes", "owner_user_id"], ["questao_assuntos", "user_id"],
  ["questao_reportes", "user_id"], ["analises_incidencia", "user_id"], ["diagnosticos", "user_id"], ["planos", "user_id"],
  ["atividades", "user_id"], ["bateria_questoes", "user_id"], ["respostas", "user_id"], ["desempenho_assuntos", "user_id"],
  ["materiais", "user_id"], ["revisoes", "user_id"], ["aulas_recomendadas", "user_id"], ["mapas_mentais", "user_id"],
  ["audios", "user_id"], ["simulados", "user_id"], ["simulado_questoes", "user_id"], ["relatorios_semanais", "user_id"],
  ["uso_ia", "user_id"], ["limites_uso", "user_id"], ["registro_operacoes", "user_id"],
];
