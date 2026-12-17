# Relatório da Etapa 12: entrega e implantação

## O que foi feito
- **Conta de demonstração** (`npm run demo`):
  - concurso fictício, plano começado há 14 dias, 80 respostas de exemplo e um assunto crítico para mostrar o reforço;
  - sem IA, sem serviços externos e sem tocar em outras contas.
- **Falha encontrada e corrigida:** uma conta com questões próprias já respondidas não podia ser excluída. As questões próprias vêm das provas que a pessoa envia. Ao recriar a conta de demonstração, a exclusão falhou e revelou o problema. Corrigido no banco (ADR-038) e coberto por um novo teste de integração.
- **Backup semanal automático** do banco pelo GitHub Actions, com restauração documentada.
- **Verificação automática a cada envio** (tipos, lint e testes de unidade) pelo GitHub Actions.
- **Documentação de entrega:**
  - instalação local (README);
  - publicação passo a passo;
  - variáveis de ambiente e integrações;
  - operação;
  - backup e restauração;
  - guia de uso;
  - APIs internas;
  - relatório de segurança;
  - relatório de consumo.

## Testes finais
- 258 de unidade e 93 de integração passando.
- 50 de navegador passando (desktop, tablet e celular).
- Tipos e lint sem erros; 0 vulnerabilidades nas dependências de produção.

## Entrega (seção 33 do comando mestre)
| Item | Onde |
|---|---|
| Código-fonte, aplicação, banco e scripts do banco | repositório `aprova-inteligente` e `supabase/migrations/` |
| Autenticação e integrações | `src/lib/auth`, `src/lib/ia`, `src/lib/youtube`, `src/lib/busca` |
| Ambiente de exemplo sem segredos | `.env.example` |
| Instalação e uso | `README.md`, `docs/uso.md` |
| APIs | `docs/api.md` |
| Testes, segurança e consumo | `docs/relatorio-etapa-11.md`, `docs/relatorio-seguranca.md`, `docs/relatorio-consumo.md` |
| Integrações que dependem de chaves | `docs/variaveis-ambiente.md` |
| Publicação | `docs/publicacao.md` |
| Backup e restauração | `docs/backup-restauracao.md` |
| Usuário de demonstração | `npm run demo` |

## O que ainda depende de configuração externa
1. **Publicar:** criar o projeto no Supabase nuvem e o projeto na Vercel e cadastrar as chaves (Gemini, YouTube e Tavily), que você já tem guardadas.
2. **E-mail de cadastro para outras pessoas:** sem SMTP próprio, o Supabase só entrega para membros da organização, 2 por hora. Para abrir a outras pessoas, é preciso um SMTP gratuito com domínio próprio, ou criar as contas pelo painel.
3. **Primeiro teste com serviços reais:** IA, YouTube, áudio e pesquisa de provas foram testados com simuladores. O primeiro teste real acontece depois da publicação, com o painel de consumo aberto.
4. **Backup:** cadastrar o segredo `SUPABASE_DB_URL` no GitHub.
5. **Editais e provas reais:** testar com 2 ou 3 editais e provas reais de bancas, para ajustar a leitura por regras.
