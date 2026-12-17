# Relatório de consumo e otimização

## Regras de economia (seção 24) e onde estão
| Regra | Implementação |
|---|---|
| Edital lido uma vez, sem IA | `src/lib/edital` (regras), hash do PDF para não processar de novo |
| Cálculos sem IA | incidência, plano, revisões, domínio, simulados, relatórios e painel são código convencional |
| Contexto mínimo e prompts padronizados | `src/lib/ia/prompts.ts` (versão `PROMPT_VERSAO`), respostas em JSON com esquema |
| Cache por hash | `cache_ia` (questões, explicações, mapas, roteiros); `audios` e `aulas` por assunto; pesquisas do YouTube em `pesquisas_youtube` |
| Não gerar de novo | mesma entrada → mesmo hash → reaproveita (conta como "reaproveitado" no painel) |
| Modelo econômico | `gemini-3.5-flash-lite` (texto) e `gemini-3.8-flash-lite-tts` (voz), ambos no plano gratuito |
| Tentativas limitadas | no máximo 3, com espera crescente; erros definitivos (chave, cota, modelo) não são repetidos |
| Sem laços automáticos | uma chamada por pedido da pessoa; mapa e áudio só sob demanda |
| Limites por pessoa e período | 24 h (IA, YouTube, pesquisa) e 30 dias (custo); aviso claro ao atingir |
| Painel de consumo | `/conta/consumo`: pedidos, novos, reaproveitados, erros, tokens, tempo, custo por operação e por modelo |
| Custo nunca inventado | só aparece quando o provedor informa tokens; senão "não informado pelo provedor" |
| Limpeza | cache vencido apagado ao gravar conteúdo novo |

## Medições (testes automáticos, sem chamadas reais)
- Telas principais com plano gerado abrem em 45 a 199 ms (build de produção local).
- Os testes confirmam o cache, os limites e a ausência de chamadas repetidas.
  - **Unidade:** IA, reforço e busca.
  - **Integração:** catálogo e cache só pelo servidor.
  - **Navegador:** "sem IA disponível".
- Banco: todas as chaves estrangeiras com índice e índices para as consultas mais usadas (ADR-032).

## O que ainda não foi medido
O consumo real de tokens e a cota real do Gemini, do YouTube e do Tavily só podem ser medidos depois da publicação, com as chaves. Sugestão: na primeira semana, abrir o painel de consumo a cada 2 ou 3 dias.
