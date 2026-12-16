# Relatório — Etapa 6: banco de questões e professor com IA

Data: 2026-12-16

## O que foi implementado
- **Serviço de IA gratuito**: Google Gemini (plano gratuito, sem cartão, modelo `gemini-3.5-flash-lite`). A chave fica só no servidor. Só vai conteúdo de estudo, nenhum dado pessoal. Política de privacidade atualizada.
- **Banco de questões**: usa primeiro as questões das provas anteriores do candidato (com gabarito, sem anuladas), depois um catálogo de questões inéditas criadas por IA para treino, e só gera novas quando faltam. Toda questão gerada é conferida (5 alternativas diferentes de A a E e gabarito entre elas, ou Certo/Errado no estilo Cebraspe, com resolução) antes de ser guardada. O formato segue a banca do concurso.
- **Baterias de 10 questões** dentro do sistema: botão "Começar" em cada estudo do plano, uma questão por vez, correção na hora, gabarito e comentário, tempo de resposta. O gabarito só vai para o navegador depois da resposta. No fim: acertos, aproveitamento, tempo total e médio, revisão de todas as respostas. O resultado atualiza o desempenho do assunto (que alimenta o plano).
- **Origem sempre visível**: "Questão oficial · nome da prova (ano)", "Adaptada" ou "Inédita criada por IA para treino. Não é questão oficial de prova e pode conter erro". Botão para reportar questão errada; ela deixa de aparecer para a pessoa.
- **Professor**: botão "Por que errei?" com explicação simples, exemplo, passo a passo, por que a resposta está errada e por que o gabarito está certo, e o tipo de erro (conceito, interpretação, cálculo, atenção, pegadinha, memorização), que fica registrado. Explicação do assunto antes das questões, adaptada ao nível do candidato.
- **Recuperação**: abaixo de 60%, botão para criar a recuperação de hoje, com aula focada nos erros reais e nova bateria de 10 questões sem repetir as anteriores, e comparação antes/depois.
- **Economia e limites**: cache das explicações, limite de 40 pedidos novos à IA por pessoa por dia (ajustável), registro de uso (tokens, duração, erros). Se a IA falhar ou o limite acabar, a tela explica e o resto funciona.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (inclui 25 novos: Gemini com rede simulada, validação das questões e explicações, montagem da bateria, recuperação) | 215 | Passou |
| Integração no banco (inclui 10 novos: isolamento de baterias, respostas, reportes e materiais; catálogo só gravado pelo servidor; questão de IA precisa do modelo) | 68 | Passou |
| Navegador, desktop e celular (inclui bateria completa com professor e recuperação, IA indisponível, tela do celular, acesso de outra pessoa) | 28 | Passou |
| Tipos e lint | — | Sem erros |

Os testes usam uma IA simulada, sem internet e sem custo, como pede o comando mestre. Ela só funciona com o banco local.

## O que falhou e foi corrigido
- A IA simulada repetia as mesmas questões a cada pedido, e a recuperação ficava sem questões novas. Corrigido; o teste confere que a recuperação não repete nenhuma questão da bateria original.
- O teste de isolamento da Etapa 2 criava questão de IA sem informar o modelo, o que a nova regra do banco agora proíbe. Teste ajustado.
- Um teste de tela pegava um reforço programado pelo plano no lugar da recuperação criada pelo botão. Teste corrigido.

## O que depende de configuração externa
- **Chave gratuita do Gemini** (`GEMINI_API_KEY`), criada em aistudio.google.com com a conta Google, sem cartão. Sem ela, as baterias usam só as questões das provas cadastradas e o professor fica desligado, com aviso na tela.
- A IA real **não foi testada** (sem chave no ambiente de testes). A qualidade das questões e explicações reais precisa ser conferida no primeiro uso.

## Limitações conhecidas
- Questões inéditas de IA podem conter erro, mesmo validadas no formato; por isso ficam identificadas e podem ser reportadas.
- O plano gratuito do Gemini tem limite por minuto e por dia. Com uso intenso, pode aparecer "limite gratuito atingido, tente mais tarde".
- O plano gratuito permite ao Google usar o conteúdo enviado; nenhum dado pessoal é enviado.
- Áudio, vídeo e simulados completos ficam para as próximas etapas.
