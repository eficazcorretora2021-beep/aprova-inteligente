# Aprova Inteligente

Seu professor particular, estrategista e treinador para concursos públicos.

Aplicação Next.js (TypeScript) + Supabase (PostgreSQL, Auth, Storage). Cada candidato usa a própria conta e os dados ficam isolados por Row Level Security.

## Estado atual

| Etapa | Situação |
|---|---|
| 1. Auditoria e arquitetura | Concluída |
| 2. Banco de dados e autenticação | Concluída (ver `docs/relatorio-etapa-2.md`) |
| 3. Cadastro e edital | Concluída (ver `docs/relatorio-etapa-3.md`) |
| 4. Pesquisa e análise de provas | Concluída (ver `docs/relatorio-etapa-4.md`) |
| 5. Diagnóstico e planejamento | Concluída (ver `docs/relatorio-etapa-5.md`) |
| 6. Questões e professor com IA | Concluída (ver `docs/relatorio-etapa-6.md`) |
| 7. Aulas, mapas mentais e áudio | Concluída (ver `docs/relatorio-etapa-7.md`) |
| 8. Revisões, simulados e relatórios | Concluída (ver `docs/relatorio-etapa-8.md`) |
| 9. Dashboard e experiência | Concluída (ver `docs/relatorio-etapa-9.md`) |
| 10. Segurança e otimização | Concluída (ver `docs/relatorio-etapa-10.md`) |
| 11. Testes finais | Concluída (ver `docs/relatorio-etapa-11.md`) |
| 12. Entrega e implantação | Concluída (ver `docs/relatorio-etapa-12.md`) |

## Rodar localmente

Requisitos: Node 22+, Docker.

```bash
npm install
npm run db:start          # sobe o Supabase local (Docker) e mostra as chaves
cp .env.example .env.local  # preencha com as chaves exibidas pelo comando acima
npm run db:reset          # aplica as migrações
npm run dev               # http://localhost:3000
```

E-mails de confirmação e recuperação de senha, em ambiente local, aparecem no Mailpit: http://127.0.0.1:54324

## Testes

```bash
npm run typecheck
npm test                  # unitários
npm run test:integracao   # banco e isolamento (exige Supabase local)
npm run test:e2e          # telas no navegador (exige Supabase local e Chrome)
```

Os testes de integração se recusam a rodar se a URL do Supabase não for local.

## Estrutura

```
supabase/migrations/     Esquema do banco e políticas de segurança
src/proxy.ts             Renova a sessão e protege rotas
src/lib/supabase/        Clientes Supabase (usuário e administrativo)
src/lib/auth/            Validação, ações de login/cadastro/senha/exclusão, sessão
src/app/(publico)/       Entrar, criar conta, recuperar senha
src/app/(app)/           Área logada (painel, concursos, minha conta)
src/lib/edital/          Leitura do PDF e interpretação do edital (sem IA)
src/lib/concursos/       Cadastro do concurso e árvore do conteúdo programático
src/lib/provas/          Provas anteriores: questões, gabaritos, classificação, relevância
src/lib/busca/           Pesquisa na web (Tavily ou Brave) e download seguro de PDFs públicos
src/lib/analise/         Cálculo de incidência e prioridade por assunto (sem IA)
src/lib/diagnostico/     Diagnóstico inicial: autoavaliação e questões com gabarito
src/lib/desempenho/      Classificação de domínio e necessidade de reforço
src/lib/planejamento/    Algoritmo do plano de estudos (regressivo, 10 questões por assunto)
tests/                   unit, integracao, e2e
docs/                    Decisões de arquitetura e relatórios por etapa
```

## Documentação

| Documento | Conteúdo |
|---|---|
| `docs/uso.md` | Guia de uso para o candidato |
| `docs/publicacao.md` | Publicar no Supabase e na Vercel (planos gratuitos) |
| `docs/variaveis-ambiente.md` | Variáveis de ambiente e integrações que dependem de chaves |
| `docs/operacao.md` | Rotina, limites de custo, e-mails, conta de demonstração e problemas comuns |
| `docs/backup-restauracao.md` | Backup semanal automático e restauração |
| `docs/api.md` | Rotas, ações de servidor, funções do banco e tabelas |
| `docs/relatorio-seguranca.md` | Segurança e LGPD |
| `docs/relatorio-consumo.md` | Consumo de IA e otimização |
| `docs/relatorio-etapa-11.md` | Relatório de testes (25 cenários) |
| `docs/decisoes.md` | Decisões de arquitetura (ADR) |

## Conta de demonstração

```bash
DEMO_SENHA='uma-senha-forte' npm run demo   # cria demo@aprova-inteligente.test com dados fictícios
```

## Variáveis de ambiente

Veja `.env.example`. `SUPABASE_SECRET_KEY` e as chaves de busca (`TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY`) só existem no servidor e nunca vão para o navegador.
