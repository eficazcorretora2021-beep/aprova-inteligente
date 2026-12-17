# Publicação (Supabase nuvem + Vercel, planos gratuitos)

Tempo estimado: 30 a 40 minutos. Nada aqui exige cartão.

## 1. Banco de dados: Supabase
1. Em supabase.com, crie um projeto novo no plano Free. A organização atual comporta mais 1 projeto gratuito. Região sugerida: São Paulo (`sa-east-1`). Guarde a senha do banco num lugar seguro.
2. Aplique as migrações, em ordem:
   - opção A, pelo computador de desenvolvimento: `npx supabase link --project-ref <ref>` e depois `npx supabase db push`;
   - opção B: pedir ao Claude para aplicar pelo conector do Supabase.
3. Em **Authentication > URL Configuration**:
   - *Site URL* = o endereço da Vercel (passo 2);
   - em *Redirect URLs*, adicione `https://SEU-ENDERECO/auth/confirmar**`.
4. Em **Authentication > Sign In / Providers > Email**, deixe "Confirm email" ligado.
5. **E-mails de cadastro e de recuperação de senha:** o serviço de e-mail padrão do Supabase manda só 2 e-mails por hora e só para membros da equipe da organização no Supabase. Isso basta para você testar com o seu e-mail. Para outras pessoas se cadastrarem, configure um SMTP próprio em **Authentication > Emails > SMTP Settings**. O Brevo é uma opção, mas exige um domínio próprio verificado. Veja `docs/operacao.md`.

## 2. Site: Vercel
1. Em vercel.com (time EFICAZ, plano Hobby), clique em **Add New > Project** e importe o repositório `aprova-inteligente` do GitHub. O framework (Next.js) é detectado sozinho.
2. Antes de publicar, cadastre as variáveis de `docs/variaveis-ambiente.md`. As chaves secretas você cola direto na Vercel; elas não passam pelo chat.
3. Clique em **Deploy**. Ao terminar, copie o endereço e confira se `NEXT_PUBLIC_SITE_URL` e a *Site URL* do Supabase usam exatamente esse endereço. Se mudou, ajuste e faça **Redeploy**.

## 3. Conferência depois de publicar
- [ ] A página inicial abre com cadeado (HTTPS).
- [ ] Criar conta com o seu e-mail, receber a confirmação e entrar.
- [ ] Cadastrar um concurso e enviar um edital em PDF.
- [ ] Gerar o plano e fazer uma bateria.
- [ ] Com a chave do Gemini, pedir "Por que errei?" uma vez. Depois conferir em **Minha conta > Consumo de IA** se aparece 1 pedido.
- [ ] Com a chave do YouTube, procurar aulas num assunto com erros.
- [ ] (Opcional) Criar a conta de demonstração: `DEMO_SENHA='...' npm run demo` com o `.env.local` apontando para o Supabase da nuvem.

## 4. Backup automático
Crie no GitHub o segredo `SUPABASE_DB_URL` (veja `docs/backup-restauracao.md`). O trabalho "Backup do banco" passa a rodar toda segunda-feira.
