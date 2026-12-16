# Relatório — Etapa 9: dashboard e experiência

Data: 2026-12-16

## O que foi implementado
- **Painel principal com dados reais**. Ele mostra:
  - o concurso ativo, com cargo, banca, data da prova e dias restantes;
  - questões feitas e percentual de acertos;
  - horas de estudo (estimadas);
  - revisões para fazer, com as atrasadas;
  - progresso do edital e do planejamento;
  - desempenho por disciplina e situação dos assuntos;
  - assuntos com maior dificuldade, com link para o reforço;
  - aulas de reforço recomendadas, evolução semanal e próximas atividades.

  Com mais de um concurso, você escolhe qual aparece no painel. Sem concurso cadastrado, o painel mostra os primeiros passos.
- **"O que preciso estudar hoje?"**: as atividades do dia e as revisões atrasadas, cada uma com botão para começar e para marcar como concluída, adiada ou não feita. Selos indicam revisão atrasada, assunto crítico e aula de reforço.
- **Navegação do concurso**: uma barra com todas as seções (visão geral, plano, simulados, relatórios, reforço, diagnóstico, provas, análise, conteúdo) aparece em todas as telas do concurso e destaca a seção atual. No celular, a barra rola para o lado sem desarrumar a página.
- **Segurança**: qualquer tela de um concurso que não é seu (ou um endereço inválido) responde "não encontrado" antes de carregar qualquer dado.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (6 novos: dias restantes, questões e acertos só do concurso, horas estimadas, progresso do edital e do plano, desempenho por disciplina, assuntos críticos com amostra mínima, revisões atrasadas, próximas atividades, painel vazio, concurso padrão) | 253 | Passou |
| Integração no banco | 81 | Passou |
| Navegador, desktop, celular e tablet de 768 px (4 novos cenários: painel vazio; painel com dados, revisão atrasada, gráficos, botão "Começar" e troca de concurso; barra de navegação em todas as seções sem rolagem lateral e 404 para outra pessoa; tablet) | 41 | Passou |
| Tipos e lint | — | Sem erros |

O painel foi conferido visualmente no computador e no celular.

## O que falhou e foi corrigido
- O indicador de revisões somava todas as revisões futuras do plano (dava 49). Agora conta só as de hoje e as atrasadas.
- Ajustes nos próprios testes: textos que apareciam em dois lugares e a área "hoje" passou a ter um nome acessível.

## O que depende de configuração externa
- Nada novo.

## Limitações conhecidas
- As horas de estudo são estimadas: o sistema mede o tempo nas questões, mas não o tempo de leitura e de aulas fora dele.
- O painel mostra um concurso por vez.
