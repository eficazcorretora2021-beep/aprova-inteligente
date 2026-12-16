# Relatório — Etapa 8: revisões, simulados e relatórios semanais

Data: 2026-12-16

## O que foi implementado
- **Revisão espaçada inteligente**: intervalos de 1, 7, 15 e 30 dias, que se ajustam ao resultado. Cada revisão é uma bateria curta de 5 questões do assunto, começando pelas que você errou. Se você erra bastante (abaixo de 60%), a revisão volta para o dia seguinte. Com resultado médio (60% a 79%), o intervalo se repete. Com 80% ou mais, o intervalo aumenta, e com domínio consistente ele é ampliado. O plano mostra a data da próxima revisão. Nenhuma revisão com questões cai nos 2 dias antes da prova.
- **Simulados** (botão "Simulados" no concurso) por assunto, por disciplina, por conjunto de disciplinas ou completos:
  - O simulado completo segue a quantidade de questões do edital quando ele informa. Se não informa, a distribuição é estimada pelo peso, e a tela avisa isso.
  - As questões aparecem uma por vez, sem correção até o fim. Dá para navegar, pular e trocar respostas antes de finalizar.
  - Ao finalizar você vê acertos, erros, questões em branco, pontuação com os pesos do edital e o tempo total e médio. Também vê o desempenho por disciplina e por assunto (gráfico e tabela), os pontos fortes, os pontos a reforçar, as recomendações e a comparação com o simulado anterior. Cada questão aparece corrigida, com gabarito e comentário.
  - O histórico mostra a evolução entre os simulados. Simulados finalizados não podem mais ser alterados.
- **Atualização automática do plano**: ao finalizar um simulado, o desempenho por assunto é recalculado e o plano de estudos é refeito com esse resultado. O plano anterior fica no histórico, com o motivo "Atualizado após o simulado de dd/mm/aaaa".
- **Relatório semanal** (botão "Relatórios" no concurso). Cada relatório mostra:
  - disciplinas e assuntos estudados;
  - questões programadas e feitas, com corretas, erradas e percentual de acerto;
  - tempo de estudo estimado;
  - gráfico por disciplina comparando com a semana anterior;
  - evolução semana a semana;
  - assuntos dominados e com dificuldade;
  - aulas recomendadas e assistidas, revisões pendentes, simulados e atividades não feitas;
  - recomendações para a próxima semana, com o botão "Recalcular plano".

  Atividades não feitas não são punidas: o relatório sugere recalcular o plano. Cada semana completa é guardada uma vez e não muda mais. A semana em andamento aparece "ao vivo".

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (17 novos: intervalos da revisão, regra da prova, tamanho da revisão, distribuição do simulado pelo edital e estimada, análise com brancos e pesos, comparação, bloqueio nos 2 últimos dias, rótulo de origem, semanas, versão do plano por dia, assuntos da semana, montagem do relatório sem punição) | 247 | Passou |
| Integração no banco (6 novos: simulado privado, uma resposta por questão, troca antes de finalizar, nada muda depois de finalizado, exclusão do concurso continua apagando tudo, revisões privadas, relatório privado, único por semana e não reescrito) | 81 | Passou |
| Navegador, desktop e celular (3 novos cenários: erro → revisão amanhã → revisão de 5 questões → próxima em 7 dias; simulado completo de ponta a ponta com troca de resposta, questão em branco, análise e plano atualizado; relatório semanal com semana guardada, tela do celular e acesso de outra pessoa bloqueado) | 34 | Passou |
| Tipos e lint | — | Sem erros |

Os testes usam IA simulada (sem internet e sem custo), aceita só com o banco local.

Cenários do comando mestre cobertos: candidato que erra repetidamente o mesmo assunto (revisão antecipada), candidato que melhora (intervalo ampliado), candidato sem tempo suficiente (atividades não feitas viram recomendação de recalcular, sem punição), simulado sem a quantidade de questões no edital (distribuição estimada e avisada), questões insuficientes (simulado menor, com aviso de quanto faltou).

## O que falhou e foi corrigido
- A migração do banco não aplicava porque o gatilho de exclusão citava dados novos. Foi refeita: a proteção contra excluir respostas virou uma política do banco, e a exclusão do concurso continua funcionando.
- O histórico de revisões não era gravado quando a próxima revisão já estava na data certa. Agora ele é sempre atualizado.
- As revisões do plano estavam com 0 questões no cadastro. Agora contam as 5 questões, e o relatório soma corretamente as questões programadas.

## O que depende de configuração externa
- Nada novo. A geração de questões para completar simulados usa a mesma chave do Gemini das Etapas 6 e 7 (`GEMINI_API_KEY`). Sem a chave, os simulados usam só as questões que já existem e avisam quando faltar.
- Simulados e revisões com IA real **não foram testados** (sem chave no ambiente de testes).

## Limitações conhecidas
- O tempo de estudo do relatório é uma estimativa: o sistema mede o tempo nas questões, mas não o tempo de leitura e de aulas fora dele.
- Um simulado completo grande, sem questões das suas provas, pode sair menor: a IA gratuita gera questões para no máximo 4 assuntos por simulado. Cadastrar provas anteriores com gabarito resolve.
- A análise do simulado indica tendências. Com menos de 20 questões a tela avisa que não é um diagnóstico definitivo. O sistema não promete aprovação.
