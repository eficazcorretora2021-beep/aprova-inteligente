# Instruções de operação

## Rotina
| Quando | O que fazer |
|---|---|
| Toda semana | Ver se o "Backup do banco" rodou (GitHub > Actions). Entrar no sistema pelo menos uma vez, para o Supabase gratuito não pausar. |
| Todo mês | Abrir **Minha conta > Consumo de IA**: conferir erros e uso perto dos limites. No Google AI Studio, conferir a cota do Gemini. |
| A cada 3 meses | Teste de restauração do backup (`docs/backup-restauracao.md`) e `npm audit` para ver atualizações de segurança. |

## Limites de uso (controle de custos)
- **Por pessoa a cada 24 h:** `IA_LIMITE_DIA` (40), `YOUTUBE_LIMITE_DIA` (5), `BUSCA_LIMITE_DIA` (20; cada busca automática gasta até 6). Conteúdo reaproveitado do cache não conta.
- **Por pessoa, no banco** (tabela `limites_uso`, editável no Supabase em Table Editor):
  - `max_chamadas_dia` (padrão 200; vale o menor entre este e `IA_LIMITE_DIA`);
  - `max_custo_mes_usd` (padrão US$ 2,00 em 30 dias).
- Quando um limite é atingido, a pessoa vê um aviso. Os pedidos novos param, e o que já foi gerado continua disponível.
- Para **desligar a IA de todo mundo** na hora, apague `GEMINI_API_KEY` na Vercel e faça **Redeploy**. O resto do sistema continua funcionando.

## E-mails (cadastro e recuperação de senha)
- **Sem SMTP próprio:** o Supabase entrega só para membros da equipe da organização e no máximo 2 por hora.
- **Para abrir o cadastro a outras pessoas:** configure SMTP em **Authentication > Emails > SMTP Settings**. Brevo: host `smtp-relay.brevo.com`, porta 587, usuário = e-mail da conta Brevo, senha = chave SMTP; exige domínio verificado.
- **Sem domínio:** crie as contas pelo painel do Supabase (**Authentication > Users > Add user**, com "Auto confirm"). O perfil é criado sozinho.

## Conta de demonstração
- **Criar ou recriar:** `DEMO_SENHA='senha-forte' npm run demo` (lê `.env.local`).
- **E-mail:** `demo@aprova-inteligente.test`, ou outro em `DEMO_EMAIL`.
- **O que contém:** concurso fictício, plano começado há 14 dias e baterias de Matemática com questões geradas por código e gabarito calculado, marcadas como "[DEMONSTRAÇÃO]".
- **O que não faz:** não chama IA nem serviços externos, e não toca em outras contas.
- **Senha:** não fica no código. Para mostrar a outras pessoas, use uma senha só de demonstração e troque depois.

## Problemas comuns
| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Site fora do ar, erro de banco | Supabase pausado | Supabase > projeto > **Resume project** |
| "O professor com IA ainda não está configurado" | falta `GEMINI_API_KEY` | cadastrar na Vercel e fazer Redeploy |
| Muitos erros de IA no painel de consumo | cota gratuita do Gemini esgotada no dia | esperar o dia seguinte; o sistema já tenta 3 vezes com espera |
| Aulas não aparecem | cota diária do YouTube (10.000 unidades) | esperar o dia seguinte |
| E-mail de confirmação não chega | limite do e-mail padrão do Supabase | SMTP próprio ou criar a conta pelo painel |
| Link do e-mail leva a "link inválido" | *Site URL* ou *Redirect URLs* do Supabase diferentes do endereço do site | corrigir em Authentication > URL Configuration |

## Atualizar o sistema
1. Desenvolver e testar localmente: `npm run typecheck`, `npm test`, `npm run test:integracao` e `npm run test:e2e`.
2. Para mudanças no banco, criar uma nova migração em `supabase/migrations` (nunca editar as já publicadas) e aplicar com `npx supabase db push`.
3. Enviar para a branch `main`. A Vercel publica sozinha e o GitHub roda os testes rápidos.
