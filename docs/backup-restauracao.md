# Backup e restauração

## O que é copiado
| Dado | Como | Frequência |
|---|---|---|
| Banco (contas, concursos, planos, respostas, relatórios, consumo) | GitHub Actions "Backup do banco" (`.github/workflows/backup.yml`): `supabase db dump` em 3 arquivos (papéis, estrutura e dados) | toda segunda, 03:00 de Brasília, e a qualquer momento em **Actions > Backup do banco > Run workflow** |
| Arquivos (PDFs de editais e provas, áudios) | não entram no dump do banco. Os PDFs são documentos que a própria pessoa enviou; cada pessoa pode baixar a lista dos seus arquivos e todos os seus dados em **Minha conta > Baixar meus dados**. Os áudios podem ser gerados de novo. | — |
| Código | o próprio GitHub (repositório privado) | a cada envio |

As cópias ficam 30 dias como *artifact* privado do repositório. Para guardar por mais tempo, baixe o arquivo zip em **Actions > (execução) > Artifacts**.

## Configurar (uma vez)
1. No Supabase: **Project Settings > Database > Connection string > URI** (modo *Session pooler*). Troque `[YOUR-PASSWORD]` pela senha do banco.
2. No GitHub: **repositório > Settings > Secrets and variables > Actions > New repository secret**, com o nome `SUPABASE_DB_URL` e o endereço acima como valor.
3. Rode uma vez em **Actions > Backup do banco > Run workflow** e confira se aparece o artifact.

## Restaurar
Use um projeto Supabase novo e vazio. Não restaure por cima de um projeto em uso.

```bash
psql "$NOVO_DB_URL" --single-transaction -v ON_ERROR_STOP=1 \
  -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql
```

Depois:
1. Troque `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` na Vercel e faça **Redeploy**.
2. Refaça a configuração de URL e de e-mail do Supabase (`docs/publicacao.md`, passo 1).

**Teste de restauração:** a cada 3 meses, restaure a cópia mais recente num projeto local (`npx supabase start`) e abra o sistema apontando para ele.

## Pausa do plano gratuito
Projetos gratuitos do Supabase são pausados depois de 7 dias sem uso. Os dados não se perdem: no painel do Supabase, abra o projeto e clique em **Resume project**. A restauração é possível por até 1 ano depois da pausa.
