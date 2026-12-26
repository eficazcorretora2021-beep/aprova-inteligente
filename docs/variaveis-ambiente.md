# Variáveis de ambiente e integrações

Modelo completo, sem segredos: `.env.example`. Na Vercel, cadastre as variáveis em **Project > Settings > Environment Variables** (ambiente *Production*).

| Variável | Obrigatória | Secreta | Para que serve | Onde conseguir (grátis, sem cartão) |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | sim | não | Endereço do projeto Supabase | Supabase > Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | sim | não (vai ao navegador, protegida pelo RLS) | Chave pública do Supabase | Supabase > Project Settings > API Keys (publishable) |
| `SUPABASE_SECRET_KEY` | sim | **sim** | Operações do servidor (cache de IA, arquivos, exclusão de conta) | Supabase > Project Settings > API Keys (secret) |
| `NEXT_PUBLIC_SITE_URL` | sim | não | Endereço público do site, usado nos links de e-mail | o domínio da Vercel, ex.: `https://aprova-inteligente.vercel.app` |
| `GEMINI_API_KEY` | não | **sim** | Professor com IA, questões inéditas, mapas mentais e áudio | aistudio.google.com > Get API key |
| `YOUTUBE_API_KEY` | não | **sim** | Aulas gratuitas do YouTube | console.cloud.google.com > YouTube Data API v3 > Credenciais |
| `TAVILY_API_KEY` | não | **sim** | Pesquisa automática de provas anteriores | app.tavily.com |
| `BRAVE_SEARCH_API_KEY` | não | **sim** | Alternativa ao Tavily (exige cartão; não recomendada) | — |
| `IA_LIMITE_DIA` | não | não | Pedidos novos à IA por pessoa a cada 24 h (padrão 40) | — |
| `YOUTUBE_LIMITE_DIA` | não | não | Pesquisas novas no YouTube por pessoa a cada 24 h (padrão 5) | — |
| `BUSCA_LIMITE_DIA` | não | não | Consultas de busca de provas por pessoa a cada 24 h (padrão 15; cada busca automática gasta até 3) | — |
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_VOZ_PROFESSOR`, `GEMINI_VOZ_ALUNO` | não | não | Trocar modelo ou vozes | — |

**Nunca** cadastre `IA_PROVEDOR` ou `YOUTUBE_PROVEDOR` na publicação: são só para testes automáticos e o sistema recusa usá-los fora do banco local.

## O que acontece sem cada chave opcional
- **Sem `GEMINI_API_KEY`:** as baterias usam só as questões das provas cadastradas. O professor, os mapas e o áudio mostram "ainda não configurado". Nada é inventado.
- **Sem `YOUTUBE_API_KEY`:** o reforço avisa que a pesquisa de aulas não está configurada.
- **Sem `TAVILY_API_KEY`:** a pesquisa automática avisa que não está configurada. O envio manual de PDF de provas continua funcionando.

## Planos gratuitos (conferido em dez/2026)
- **Gemini, plano gratuito:** sem custo e sem cartão. O Google pode usar os dados enviados para melhorar os produtos, por isso só vai conteúdo de estudo, nunca dados pessoais.
- **YouTube Data API:** 10.000 unidades por dia por projeto; cada pesquisa custa 100. As pesquisas repetidas são reaproveitadas.
- **Tavily:** 1.000 pesquisas por mês.
