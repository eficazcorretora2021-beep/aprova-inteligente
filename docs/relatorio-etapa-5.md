# Relatório — Etapa 5: diagnóstico e planejamento

Data: 2026-12-16

## O que foi implementado
- **Diagnóstico inicial**: autoavaliação por disciplina e questões de diagnóstico (até 5 por disciplina, assuntos variados), tiradas das provas anteriores com gabarito que o candidato cadastrou. Uma questão por vez, com tempo de resposta e grau de confiança opcional. Correção no servidor. Resultado por disciplina e assunto, com aviso de que poucas questões não bastam para afirmar domínio.
- **Classificação de domínio** (não iniciado, em aprendizagem, em desenvolvimento, necessita reforço, em revisão, domínio consistente) com volume mínimo de 10 respostas, consistência em pelo menos 2 sessões, desempenho recente e dificuldade. Faixas de reforço do comando mestre: abaixo de 40%, 40–59%, 60–74%, a partir de 75%.
- **Algoritmo do plano de estudos** (sem IA): considera data da prova, data de início, horas por dia, dias da semana, prioridade dos assuntos (análise de incidência ou peso do edital), domínio estimado e o que já foi estudado. Cada assunto programado tem bateria de 10 questões. Com pouco tempo, reduz o número de assuntos do dia, nunca a bateria. Inclui revisões (1, 7, 15 e 30 dias) sem passar da prova.
- **Planejamento regressivo**: fases base, aprofundamento, intensiva, reta final, revisão leve e véspera. Os dois dias antes da prova têm só revisão leve, organização e descanso.
- **Transparência**: o plano mostra assuntos sem bateria, cobertura reduzida, riscos e sugestões, e avisa que não garante aprovação. Sem data da prova, gera plano provisório de 8 semanas.
- **Telas**: Diagnóstico e Plano de estudos, com "O que estudar hoje", próximos 14 dias, plano completo e atividades passadas. Cada atividade pode ser marcada como concluída, adiada ou não feita. Recalcular cria nova versão; as anteriores ficam no histórico.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (inclui 45 de planejamento e domínio, 5 de diagnóstico) | 190 | Passou |
| Integração no banco (inclui versões do plano, regras dos 2 últimos dias no banco, isolamento) | 58 | Passou |
| Navegador, desktop e celular (inclui diagnóstico completo, plano, prova em 2 dias, sem data, acesso de outra pessoa) | 25 | Passou |
| Tipos e lint | — | Sem erros |

Cenários do comando mestre cobertos: 180, 90, 30, 7, 3, 2 e 1 dia(s) até a prova; 3 horas e 1 hora por dia (e 30 minutos); dias sem estudo; atividade abandonada e retomada (marcar e recalcular); mudança da data da prova; edital sem data. Em todos, o teste confere que cada bateria tem 10 questões, que o tempo do dia é respeitado e que os dois últimos dias não têm treino intensivo.

## O que falhou e foi corrigido
- Com muito tempo até a prova, o plano ficava vazio depois de percorrer o edital. Agora segue com baterias de prática em rodízio.
- Alguns assuntos fracos nunca recebiam reforço porque os mais prioritários sempre passavam na frente. Agora há rodízio justo.
- Um assunto podia aparecer duas vezes no mesmo dia (revisão e bateria). Corrigido.
- Na fase intensiva, o reforço ocupava o lugar de assuntos novos relevantes e deixava metade do edital de fora. Ajustado.

## Limitações conhecidas
- O diagnóstico depende de provas anteriores com gabarito cadastradas. Sem elas, vale só a autoavaliação. O banco de questões próprio vem na Etapa 6.
- As baterias de 10 questões aparecem no plano, mas ainda não são aplicadas dentro do sistema (Etapa 6). Por enquanto, o candidato marca a atividade quando fizer.
- Simulados entram no plano na Etapa 8. As revisões usam intervalos fixos; o ajuste pelo desempenho vem na Etapa 8.
- Tempo estimado por bateria: 45 minutos (15 de explicação e 30 de questões). Pode ser ajustado depois do uso real.

## O que depende de configuração externa
- Nada nesta etapa.
