# Relatório — Etapa 2: banco de dados e autenticação

Data: 2026-12-16

## O que foi implementado
- Projeto Next.js 16 + TypeScript + Tailwind.
- Esquema completo do banco (28 tabelas) para todos os módulos do comando mestre, com RLS em todas as tabelas, chaves compostas (id, user_id), validações e gatilhos (`supabase/migrations/20261216140506_esquema_inicial.sql`).
- Cadastro com confirmação por e-mail, login, sair, recuperação de senha, troca de senha, exclusão de conta com todos os dados.
- Proteção de rotas no proxy e nova verificação no servidor em cada página protegida.
- Páginas provisórias de termos de uso e política de privacidade.
- Cabeçalhos de segurança (X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy).

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (validação, mensagens, rotas, redirecionamento seguro) | 33 | Passou |
| Integração no banco (persistência, isolamento, concorrência, integridade, exclusão) | 21 | Passou |
| Navegador, desktop e celular (cadastro, login, sessão, recuperação, exclusão, responsividade) | 12 (+4 só no desktop) | Passou |
| Tipos (tsc) e lint (eslint) | — | Sem erros |
| Chave secreta no código enviado ao navegador | — | Não encontrada |

Destaques do isolamento: outro usuário não lê, não altera, não apaga e não cria dados em nome de outro; não consegue vincular disciplinas, assuntos ou planos a concursos alheios mesmo sabendo o id (erro 23503); visitante sem login não lê nenhuma tabela; 30 gravações simultâneas de dois usuários ficaram separadas.

## O que falhou e foi corrigido
- Download do navegador de testes bloqueado pela rede; usado o Google Chrome já instalado.
- Criação do repositório no GitHub bloqueada para esta sessão; o código está guardado nos arquivos do projeto até o repositório existir.

## O que depende de configuração externa
- Repositório no GitHub (criar `aprova-inteligente` privado e adicionar ao projeto).
- Projeto Supabase na nuvem e Vercel: só na primeira publicação de teste, com autorização.
- Envio de e-mail em produção: o Supabase gratuito tem limite baixo de e-mails por hora; antes da publicação real será preciso um serviço de e-mail (SMTP).
- Textos de termos e privacidade: revisão jurídica.
