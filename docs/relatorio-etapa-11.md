# Relatório da Etapa 11: testes finais

## Resultado da bateria completa (17/12/2026, depois das correções)
| Verificação | Resultado |
|---|---|
| TypeScript (tipos) | sem erros |
| ESLint | sem erros |
| Testes de unidade (Vitest) | 258 passando |
| Testes de integração com banco real local (Vitest) | 92 passando |
| Testes de navegador (Playwright, build de produção) | 50 passando, 0 falhando (26 pulados: são só de desktop ou só de celular) |
| Vulnerabilidades em dependências de produção (`npm audit`) | 0 |

Nenhum teste automatizado chama IA, YouTube ou pesquisa reais: todos usam provedores simulados e o banco local.

## Falhas encontradas e corrigidas nesta etapa
1. **Mesmo assunto com bateria e revisão no mesmo dia.** O novo teste de 300 combinações achou um caso: com 30 dias até a prova, 4 h por dia e 3 dias da semana disponíveis, um assunto recebia recuperação (10 questões) e revisão (5 questões) no mesmo dia. Corrigido no gerador do plano: a revisão extra pula assuntos que já têm bateria naquele dia.
2. **Lista de aulas mudava de ordem.** Depois de marcar uma aula como assistida, a lista podia mudar de ordem, porque as 3 recomendações eram gravadas no mesmo instante. Agora a ordem tem desempate fixo.
3. **Data de início em UTC.** Encontrada já no começo desta rodada e registrada na Etapa 10: depois das 21 h de Brasília, a data padrão de início virava o dia seguinte.

Depois das correções, a bateria inteira foi repetida e passou. A seção de reforço também foi repetida 3 vezes seguidas, sem falha.

## Cenários obrigatórios (seção 29 do comando mestre)
| # | Cenário | Onde é testado |
|---|---|---|
| 1-5 | 180, 90, 30, 7 e 3 dias | unidade: planejamento ("candidato com N dias", 180 e 7 dias detalhados, 3 dias só 1º dia com bateria) |
| 6 | 2 dias | unidade (nenhuma bateria) e navegador ("faltando 2 dias") |
| 7 | 1 dia | unidade (só revisão leve e orientações) |
| 8 | 3 horas diárias | unidade (vários assuntos, 10 questões cada) |
| 9 | 1 hora diária | unidade (reduz assuntos, nunca a bateria) e 30 min |
| 10 | Não estuda em certos dias | unidade (nada programado nesses dias) |
| 11 | Erra repetidamente o mesmo assunto | unidade (revisão antecipada, recuperação abaixo de 60%) e navegador (bateria 0 de 10, recuperação) |
| 12 | Melhora após aula do YouTube | navegador: reforço (erra, recebe aulas, assiste, melhora) |
| 13 | Abandona atividade e retorna | navegador: **novo**, sai no meio da bateria e retoma na questão 4 com as respostas salvas |
| 14 | Altera a data da prova | unidade e navegador (edição da data e histórico) |
| 15 | Edital sem data | unidade, integração e navegador (plano provisório) |
| 16 | Sem provas anteriores | unidade (análise só pelo peso do edital) |
| 17 | Menos de 10 provas | unidade (amostra insuficiente) |
| 18 | Bancas diferentes | unidade (identifica a mistura) |
| 19 | Gabarito divergente | unidade (definitivo prevalece, divergência registrada) |
| 20 | Falha da IA | unidade (3 tentativas com espera, mensagem clara) e navegador (sem IA, nada inventado) |
| 21 | Falha do YouTube | unidade (cota, chave recusada, instabilidade) |
| 22 | Falha do áudio | unidade (erro claro, sem áudio falso) |
| 23 | PDF inválido ou protegido | unidade e navegador (mensagens claras) |
| 24 | Dois usuários ao mesmo tempo | integração (gravações simultâneas separadas) |
| 25 | Tentar acessar dados de outro | integração (isolamento em todas as tabelas e arquivos) e navegador (404 em todas as telas) |

**Regras verificadas em todos os cenários:** um novo teste gera 300 planos com combinações variadas de prazo (1 a 200 dias), horas por dia (30 min a 8 h), dias da semana e tamanho do edital. Em cada plano ele confere:
- os 2 últimos dias só têm revisão leve;
- cada assunto programado tem 10 questões (revisão espaçada, 5);
- a carga cabe no tempo do dia;
- nada é marcado nos dias indisponíveis;
- nenhuma revisão cai depois da prova;
- nenhum assunto se repete no mesmo dia.

## Testes exigidos na seção 28
- **Unidade:**
  - pontuação, percentuais, plano diário e regressivo e regra das 10 questões;
  - revisões, dificuldades, classificação de domínio e dias restantes.
- **Integração:**
  - cadastro e edital, edital e disciplinas, provas e análise, plano e questões, respostas e diagnóstico;
  - reforço e aulas, aulas no cronograma, mapas e áudio, simulados e plano, relatórios.
- **Interface:**
  - desktop, tablet (768 px) e celular (Pixel 7), navegação, formulários, envio de PDF;
  - questões, gráficos, salvamento e retomada de sessão.
- **Segurança:**
  - login, recuperação de senha, rotas protegidas, isolamento entre usuários, validação de arquivos;
  - exportação de dados, cabeçalhos e nenhuma chave no código do navegador;
  - auditoria do banco (RLS, privilégios, funções).
- **Desempenho e custos:**
  - cache de IA e de pesquisas (não repete), limite diário e mensal, painel de consumo;
  - hash de PDFs (não processa duas vezes), tempo das telas principais (menos de 0,2 s com plano gerado).

## Limitações (dependem de configuração externa ou de material real)
- IA (Gemini), YouTube, pesquisa de provas (Tavily) e áudio foram testados só com provedores simulados. As chaves reais entram na publicação (Etapa 12), e lá será feito um teste controlado com chamadas reais.
- A leitura de editais e provas foi testada com documentos de exemplo, não com editais reais de bancas.
