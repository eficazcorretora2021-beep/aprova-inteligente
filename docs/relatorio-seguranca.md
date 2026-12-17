# Relatório de segurança e LGPD

| Requisito (seção 26) | Como está implementado | Testado em |
|---|---|---|
| Autenticação segura e senha com hash | Supabase Auth (bcrypt), senha mínima, confirmação por e-mail | e2e autenticação |
| Recuperação de senha | link por e-mail, sem revelar se o e-mail existe | e2e autenticação |
| Controle de sessão e proteção de rotas | cookies httpOnly renovados em `src/proxy.ts`; área logada exige sessão; visitante vai para o login | e2e + unidade (rotas) |
| Isolamento por usuário | RLS forçado em 34 tabelas; FKs compostas `(id, user_id)` impedem pendurar dados em registros de outra pessoa; 404 para concurso alheio | integração (isolamento, auditoria) + e2e |
| Validação de entradas | zod em todas as ações; restrições `check` no banco; PDFs conferidos (tipo, tamanho, senha, escaneado) | unidade + integração |
| Proteção contra injeções | consultas parametrizadas (supabase-js/PostgREST); funções com `search_path` vazio; React escapa o HTML; CSP | integração (auditoria) |
| Download de links externos | só endereços públicos (bloqueia rede interna), só PDF | unidade (busca) |
| Controle de permissões | visitante sem nenhum privilégio; funções internas não chamáveis; buckets privados | integração (auditoria) |
| Chaves secretas | só no servidor (`server-only`); teste confirma que nenhuma chave nem nome de variável secreta vai ao navegador | e2e segurança |
| Cabeçalhos | CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy | e2e segurança |
| Backups | GitHub Actions semanal (`docs/backup-restauracao.md`) | depende do segredo na nuvem |
| Registro de operações | `registro_operacoes` (concurso, edital, conteúdo, data da prova, plano, troca de senha, exportação de dados) | integração |
| Política de privacidade e termos | `/privacidade` e `/termos` | e2e |
| Exclusão de conta e dados | apaga arquivos nos 3 buckets e depois a conta (cascata em todas as tabelas) | integração (LGPD) + e2e |
| Acesso e portabilidade (LGPD) | "Baixar meus dados" (JSON completo, só da pessoa) | integração + e2e |
| Dependências | `npm audit` de produção: 0 vulnerabilidades (17/12/2026) | — |

## Falhas encontradas e corrigidas nas Etapas 10 a 12
1. Exclusão de conta deixava arquivos em subpastas e no bucket de provas.
2. Visitante tinha privilégios de tabela (o RLS bloqueava, mas agora são duas barreiras).
3. Uma função interna era executável pela API.
4. O limite mensal de custo não era aplicado.
5. Uma conta com questões próprias já respondidas não podia ser excluída.

## Riscos aceitos e pendências
- `script-src 'unsafe-inline'` na CSP: necessário para o Next.js sem nonce (ADR-036).
- No plano gratuito do Gemini, o Google pode usar os dados enviados para treino: só vai conteúdo de estudo, nunca nome, e-mail ou respostas identificadas.
- E-mail padrão do Supabase serve só para testes (`docs/operacao.md`).
