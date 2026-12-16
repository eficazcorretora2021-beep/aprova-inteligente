# Relatório — Etapa 7: aulas do YouTube, mapas mentais e áudio

Data: 2026-12-16

## O que foi implementado
- **Tela de Reforço** (novo botão "Reforço" no concurso): assuntos agrupados pelas faixas do comando mestre (abaixo de 40% intensivo, 40–59% complementar, 60–74% acompanhar, 75% ou mais manter), com aviso de confiança baixa quando há poucas respostas. Cada assunto tem sua página de reforço. O fim da bateria abaixo de 75% leva direto a ela.
- **Aulas gratuitas do YouTube** pela API oficial (grátis): pesquisa no assunto exato, só vídeos públicos, sem transmissão ao vivo, de 4 a 90 minutos, com o assunto no título; até 3 por vez. Cada aula mostra título, canal, professor ("não informado pelo YouTube", porque a API não traz), link, duração, assunto, nível (quando o título indica), data de publicação, motivo com o seu percentual real, gratuidade e data da verificação. Dá para assistir dentro do sistema quando o vídeo permite.
- **Aula no cronograma**: "Colocar no plano de hoje" cria uma atividade de reforço com o tempo da aula reservado. A aula só conta como assistida quando você marca, com avaliação opcional de utilidade. Depois: 10 questões novas do assunto e comparação antes/depois, que fica registrada na aula.
- **Mapa mental** a partir dos seus erros reais: conceito central, regras, exceções, exemplos, erros comuns, dicas e relações, em cartões que cabem no celular. Mapas anteriores ficam salvos. Sem erros novos, não gera de novo.
- **Áudio com duas vozes** (professor e aluno): roteiro com introdução, explicação, exemplos, perguntas, respostas, recapitulação e dicas, baseado nos seus erros; voz do Gemini (modelo gratuito). Só gera quando você pede, com player para ouvir, pausar e repetir, e a conversa em texto. Áudio igual é reaproveitado.
- **Economia e regras de uso**: pesquisas do YouTube reaproveitadas por até 30 dias e limite de 5 pesquisas novas por pessoa por dia; dados dos vídeos atualizados ou apagados a cada 30 dias, como exigem as políticas do YouTube; atribuição "Fonte: YouTube"; termos de uso e política de privacidade atualizados.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (inclui 15 novos: YouTube com rede simulada, escolha das aulas, motivo, prazo de 30 dias, mapa, roteiro, voz com duas pessoas) | 230 | Passou |
| Integração no banco (inclui 7 novos: catálogo de aulas só pelo servidor, recomendações e mapas privados, aula no plano, regra dos 2 dias, arquivo de áudio só do dono) | 75 | Passou |
| Navegador, desktop e celular (inclui erro no assunto → aulas → assistida → 10 questões → melhora; mapa; áudio; tela do celular; acesso de outra pessoa) | 30 | Passou |
| Tipos e lint | — | Sem erros |

Os testes usam YouTube, IA e voz simulados (sem internet e sem custo), aceitos só com o banco local.

Cenários do comando mestre cobertos: candidato que erra repetidamente o mesmo assunto (reforço intensivo), candidato que melhora após uma aula do YouTube (0% → 100% na simulação), falha na pesquisa do YouTube (cota, chave recusada, instabilidade: mensagem clara, resto do sistema funciona), falha na geração de áudio (sem áudio na resposta ou modelo indisponível: nenhum áudio falso, mostra o erro e o texto).

## O que falhou e foi corrigido
- O YouTube simulado devolvia títulos sem o nome do assunto, e a regra do "assunto exato" descartava todos. O simulado foi ajustado para se comportar como uma busca real.
- Áudios curtos apareciam como "0 min". Agora mostram os segundos.

## O que depende de configuração externa
- **Chave gratuita da API do YouTube** (`YOUTUBE_API_KEY`): no Google Cloud, com a mesma conta Google, ativar "YouTube Data API v3" e criar uma chave. Sem ela, a tela avisa e o resto do reforço funciona.
- **Chave do Gemini** (`GEMINI_API_KEY`, a mesma da Etapa 6): necessária para o mapa mental e o áudio.
- YouTube, mapa e áudio reais **não foram testados** (sem chaves no ambiente de testes). A qualidade das aulas escolhidas e das vozes em português precisa ser conferida no primeiro uso.

## Limitações conhecidas
- A cota gratuita do YouTube é de cerca de 100 pesquisas por dia para todo o aplicativo; o reaproveitamento por 30 dias e o limite por pessoa ajudam, mas com muitos usuários a cota pode acabar no dia.
- A gratuidade é a do vídeo no YouTube. Algumas aulas podem divulgar cursos pagos; o sistema não recomenda cursos pagos, mas não controla o que o professor fala no vídeo.
- Cada áudio ocupa de 3 a 6 MB. O plano gratuito do Supabase tem 1 GB de armazenamento.
- O plano gratuito do Gemini permite ao Google usar o conteúdo enviado; nenhum dado pessoal é enviado.
