# APIs internas

O sistema não tem API pública. A comunicação entre navegador e servidor usa **ações de servidor** do Next.js (funções `"use server"`). Cada ação:
- exige a sessão da pessoa;
- valida a entrada com zod;
- grava com o cliente da própria pessoa (RLS);
- devolve `{ ok, mensagem }` ou um objeto de resultado.

As chaves secretas (Supabase secret, Gemini, YouTube, Tavily) só são usadas no servidor.

## Rotas HTTP
| Rota | Método | O que faz |
|---|---|---|
| `/auth/confirmar` | GET | Recebe os links de e-mail (`code` ou `token_hash` + `type`) e redireciona para `proximo`, aceitando só caminhos internos |
| `/conta/exportar` | GET | LGPD: JSON com todos os dados da pessoa logada (401 sem sessão) |

## Ações de servidor (`src/lib/*/acoes.ts`)
| Módulo | Ações |
|---|---|
| `auth` | `cadastrar`, `entrar`, `recuperarSenha`, `definirNovaSenha`, `sair`, `excluirConta` (apaga arquivos e depois a conta) |
| `concursos` | `salvarConcurso`, `processarEdital` (PDF até 20 MB, leitura por regras, hash para não repetir), `salvarConteudo`, `confirmarDataProva` |
| `provas` | `descobrirProvas`, `listarCargosDoEdital`, `criarConcursoRapido`, `importarConteudoDoEdital` e `importarProvaAutomatica` (busca automática pelo nome do concurso, em `src/lib/provas/automatico.ts`), `salvarProva`, `descartarProva`, `removerProva`, `processarArquivoProva`, `baixarProvaDoLink` (só endereços públicos), `reclassificarQuestoes`, `corrigirAssuntoDaQuestao`, `calcularAnalise` |
| `diagnostico` | `salvarAutoavaliacao`, `iniciarQuestoesDiagnostico`, `responderDiagnostico`, `concluirDiagnostico` |
| `planejamento` | `gerarPlanoDeEstudos` (algoritmo em `gerar.ts`, gravação pela RPC `criar_plano`), `marcarAtividade` |
| `questoes` | `montarBateria` (10 questões), `responderQuestaoBateria`, `finalizarBateria`, `explicarErro`, `gerarExplicacaoAssunto`, `iniciarRecuperacao`, `reportarQuestao` |
| `reforco` | `recomendarAulas` (YouTube Data API), `agendarAula`, `marcarAulaAssistida`, `avaliarAula`, `descartarAula`, `questoesDepoisDaAula`, `gerarMapaMental`, `gerarAudio` |
| `simulados` | `criarSimulado`, `responderSimulado`, `finalizarSimulado` (recalcula desempenho e plano), `descartarSimulado` |

Toda chamada de IA passa por `executarIA` (`src/lib/ia/executar.ts`), que cuida de:
- cache por hash;
- limites diários e mensais;
- registro em `uso_ia`;
- validação da resposta;
- no máximo 3 tentativas com espera crescente.

## Funções do banco (RPC)
| Função | Quem chama | O que faz |
|---|---|---|
| `criar_plano(p_concurso, p_parametros, p_avisos, p_motivo, p_atividades)` | pessoa logada | Grava nova versão do plano (a anterior fica no histórico) e confere no banco a regra das 10 questões e dos 2 últimos dias |
| `salvar_conteudo_programatico(p_concurso, p_arvore)` | pessoa logada | Salva a árvore disciplinas > assuntos > subassuntos, mantendo os ids dos que continuam |
| `questao_visivel`, `simulado_finalizado` | políticas e verificações | Funções auxiliares de segurança |

Gatilhos internos (não chamáveis pela API): `criar_perfil_novo_usuario`, `questao_prova_mesmo_dono`, `proteger_historico_plano`, `atividade_respeita_prova`, `simulado_finalizado_imutavel`, `tocar_updated_at`.

## Tabelas (34, todas com RLS forçado)
| Grupo | Tabelas |
|---|---|
| Pessoa | `perfis`, `limites_uso`, `registro_operacoes`, `uso_ia` |
| Concurso e edital | `concursos`, `editais`, `disciplinas`, `assuntos` |
| Provas e questões | `provas`, `fontes`, `bancas`, `concurso_provas`, `prova_arquivos`, `questoes`, `questao_assuntos`, `questao_reportes`, `analises_incidencia` |
| Estudo | `diagnosticos`, `planos`, `atividades`, `bateria_questoes`, `respostas`, `desempenho_assuntos`, `materiais`, `revisoes` |
| Reforço | `aulas`, `aulas_recomendadas`, `pesquisas_youtube`, `mapas_mentais`, `audios` |
| Avaliação | `simulados`, `simulado_questoes`, `relatorios_semanais` |
| Só servidor | `cache_ia`, `pesquisas_youtube` (sem política de acesso para usuários) |

Arquivos ficam em 3 buckets privados (`editais`, `provas`, `audios`), sempre numa pasta com o id da pessoa. O esquema completo está em `supabase/migrations/`.
