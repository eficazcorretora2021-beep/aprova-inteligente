# Relatório da Etapa 10: segurança e otimização

## O que foi feito
- **Permissões:** auditoria completa do banco. Todas as tabelas já tinham RLS; agora o visitante sem login não tem nenhum privilégio nas tabelas (segunda barreira) e duas funções internas deixaram de ser chamáveis pela API. Um teste automático revisa o catálogo do banco a cada execução.
- **LGPD:**
  - novo botão "Baixar meus dados" em Minha conta (arquivo JSON com tudo o que o sistema guarda sobre a pessoa, só dela);
  - a exclusão de conta agora apaga de verdade todos os arquivos (editais, provas e áudios em todas as subpastas). **Falha corrigida:** antes, arquivos em subpastas e o bucket de provas ficavam para trás;
  - política de privacidade atualizada.
- **Banco:** 31 índices que faltavam em chaves estrangeiras e 5 índices para as consultas mais usadas.
- **IA e cache:**
  - o limite mensal de custo por pessoa (US$ 2,00) passou a ser aplicado (antes só existia no banco);
  - o cache de IA vencido é apagado automaticamente.
- **Painel de consumo** (Minha conta > Consumo de IA): pedidos, reaproveitamento do cache, erros, tokens, tempo, custo por operação e por modelo, e uso das últimas 24 h contra cada limite. O custo aparece como "não informado pelo provedor" quando o provedor não informa; nunca é inventado.
- **Cabeçalhos de segurança:** Content-Security-Policy e HSTS, além dos que já existiam.
- **Falha corrigida (fuso):** a data de início padrão do concurso usava o dia em UTC, que depois das 21 h de Brasília já é o dia seguinte. Seis testes do plano falharam por isso à noite; corrigido no banco.
- Dependências de produção: `npm audit`, 0 vulnerabilidades.

## Testes
- 257 testes de unidade e 92 de integração passando. Novos:
  - auditoria do banco (7);
  - LGPD: arquivos em subpastas, exportação completa e isolada (4);
  - resumo de consumo e limite de custo (4).
- Playwright: 48 passando (25 pulados por serem só desktop ou só celular). Novos:
  - cabeçalhos de segurança e nenhuma chave secreta no código do navegador;
  - "Baixar meus dados" sem dados de outra pessoa, e recusado sem login;
  - painel de consumo;
  - desempenho.
- Desempenho medido com plano gerado (build de produção, máquina de testes): painel 106-127 ms, plano 174-199 ms, demais telas 45-96 ms. Meta do teste: menos de 3 s.

## Depende de configuração externa
- O custo real só aparece quando houver chave do Gemini configurada; no plano gratuito ele é zero.
- HSTS só tem efeito com HTTPS (na Vercel é automático).
