# Registro de decisões de arquitetura

## ADR-001 — Contas individuais com dados isolados
Data: 2026-12-16. Decidido pela responsável do produto.
Cada pessoa cria a própria conta. Todas as tabelas com dados do candidato têm `user_id` e políticas RLS que só permitem acesso às próprias linhas. Alternativa descartada: uso sem conta com dados no navegador (sem histórico entre aparelhos e sem controle de custo de IA por pessoa).

## ADR-002 — Next.js sem `cacheComponents`
Quase todas as telas dependem do usuário logado. Renderização dinâmica simples é mais estável e fácil de manter. Pode ser reavaliado na Etapa 10.

## ADR-003 — Chaves estrangeiras compostas (id, user_id)
Chaves estrangeiras ignoram RLS. Para impedir que um usuário vincule dados a registros de outro (conhecendo o id), toda tabela filha referencia o pai por `(id, user_id)`.

## ADR-004 — Catálogos compartilhados gravados só pelo servidor
Bancas, fontes, provas públicas, questões públicas, aulas do YouTube e cache de IA são compartilhados para economizar pesquisas e chamadas de IA. Usuários só leem; gravação apenas com a chave secreta no servidor. Questões privadas têm `owner_user_id`; usuário comum não pode marcar questão como oficial.

## ADR-005 — Planejamento versionado
Recalcular gera nova versão (`planos.versao`) ligada à anterior. Parâmetros de uma versão não podem ser alterados (gatilho) e o usuário não exclui planos.

## ADR-006 — Regras pedagógicas também no banco
Atividade de estudo/recuperação exige `qtd_questoes = 10`; revisão leve e descanso exigem 0. O algoritmo (Etapa 5) é a primeira barreira, o banco é a última.

## ADR-007 — Confirmação de e-mail obrigatória e mensagens neutras
Cadastro e recuperação de senha respondem da mesma forma exista ou não o e-mail, para não revelar quem tem conta. Senha mínima: 8 caracteres com letras e números.

## ADR-008 — Leitura do edital por regras, sem IA (Etapa 3)
A extração de texto (unpdf) e a interpretação (data da prova, banca, disciplinas, assuntos, quadro de provas) são feitas por código, sem custo. O texto é extraído uma única vez e guardado em `editais.texto_extraido`; a interpretação fica em `editais.estrutura_extraida`. A IA poderá refinar casos difíceis numa etapa futura, usando só o trecho do conteúdo programático. Toda leitura automática passa por conferência do candidato antes de ser salva.

## ADR-009 — Envio do PDF direto ao armazenamento
O navegador envia o PDF ao bucket privado `editais` (pasta do próprio usuário), com o nome igual ao hash SHA-256 do conteúdo. O servidor baixa, confere o hash e processa. Evita o limite de tamanho de requisição das funções do servidor e impede reprocessar o mesmo arquivo. PDFs que falham na leitura são apagados do armazenamento.

## ADR-010 — Salvar o conteúdo programático preservando ids
A função `salvar_conteudo_programatico` (transação única, com RLS) casa disciplinas e assuntos pelo nome normalizado (`chave`): o que continua mantém o id e, portanto, o histórico de desempenho; o que sai é removido. Remover um assunto não apaga respostas (a referência fica nula).

## ADR-011 — Pesquisa de provas: Tavily gratuito, resultados não são guardados (Etapa 4)
A API de busca do Google (Custom Search JSON) não aceita novos clientes e será desligada em 1º/1/2027. A Brave Search API exige cartão de crédito mesmo no crédito gratuito, o que a responsável não tem. Escolhido o plano gratuito da Tavily (1.000 pesquisas por mês, renova todo mês, sem cartão). A Brave continua implementada como alternativa (`BRAVE_SEARCH_API_KEY`).
Os termos dos dois serviços proíbem guardar, fazer cache ou montar banco de dados com os resultados da busca. Por isso a pesquisa devolve as sugestões só para a tela, sem gravar nada (nem cache, nem catálogo). Fica salvo apenas o que o candidato confirma no formulário (ex.: o link da prova que ele conferiu) e o que vem do PDF oficial baixado. O registro de uso guarda só contagem, custo e duração. O provedor fica atrás da interface `ProvedorBusca` (`src/lib/busca`). Cada pesquisa faz no máximo 3 consultas, com limite diário por pessoa (`BUSCA_LIMITE_DIA`). Sites pagos de questões são descartados; sites de bancas e órgãos públicos têm prioridade.

## ADR-041 — Busca automática pelo nome do concurso (substitui a confirmação manual da ADR-011)
A pessoa escreve só o nome do concurso, com ou sem edital aberto. O sistema acha o último concurso e os anteriores, baixa cadernos e gabaritos e grava as questões sem confirmação uma a uma. As únicas perguntas são a escolaridade e o cargo.
- **Escolaridade e cargos:** a lista junta os cargos que têm prova, os do último edital de abertura e os citados em notícias. Do edital, só entra cargo escrito nele, e o nível só vale com o trecho que o comprove; sem isso, aparece como provável ou não informado. Cargo sem prova achada ganha uma busca só para ele; se continuar sem, o concurso é cadastrado e a tela avisa.
- **Busca:** até 6 consultas ao Tavily, usadas só para saber quais páginas oficiais abrir. A primeira lê notícias; com elas, a IA diz o nome por extenso do órgão e quais concursos ele já fez, com a banca. Depois há uma consulta por concurso (até 4) só no site da banca dele e uma em todas as bancas. O que a IA sabe de memória só orienta a pesquisa: um concurso passado só aparece na tela se uma notícia citar o ano e a banca. O resultado não é gravado. Fica salvo o endereço do caderno baixado, obtido ao abrir a página da banca. Só são abertos domínios de bancas e órgãos públicos; sites pagos ou com verificação humana não são usados nem contornados.
- **IA sem poder inventar:** a IA recebe listas numeradas e devolve apenas os números dos arquivos, das linhas de texto de apoio e das disciplinas. Endereços, enunciados e respostas saem sempre do arquivo oficial, lidos por código.
- **Gabarito:** arquivos com vários tipos ou cargos são separados. Se não for possível saber qual vale para o caderno, a questão fica sem gabarito e não entra no simulado. Antes, as respostas de tipos diferentes podiam se misturar.
- **O que fica de fora:** questões que dependem de imagem, de sublinhado ou de um texto não localizado, questões anuladas e provas escaneadas. A tela diz o motivo.
- **Simulado de provas reais:** só questões oficiais com gabarito, na proporção em que os assuntos caíram, sem completar com IA.
- **Limite conhecido:** algumas bancas recusam acesso automático. Nesses casos a tela mostra o link e a pessoa pode enviar o PDF.

## ADR-012 — Provas anteriores com metadados privados
`concurso_provas` guarda nome, ano, banca, órgão, cargo e link da prova escolhida por cada pessoa (com RLS), e `prova_id` (catálogo compartilhado) passou a ser opcional. Assim, uma prova enviada por alguém não aparece para outras pessoas. As questões extraídas ficam em `questoes` com `owner_user_id` do dono e são gravadas pelo servidor; um gatilho impede ligar questão a prova de outra pessoa e o banco exige prova de origem para questão oficial.

## ADR-013 — Classificação de questões por palavras-chave, sem IA
A disciplina vem da seção da prova (casamento pelo nome). O assunto vem de palavras-chave do nome do assunto no edital, com pesos e uma lista de sinônimos. Quando a confiança é baixa a questão fica "sem assunto". A correção manual do candidato é preservada nas reclassificações. A IA poderá ajudar nos casos sem assunto numa etapa futura.

## ADR-014 — Download de PDF a partir de link com proteção contra SSRF
O servidor só baixa de `http(s)`, recusa endereços de rede interna (inclusive após redirecionamento, no máximo 3), limita a 20 MB e exige conteúdo PDF. Limitação conhecida: a checagem é feita pela resolução de DNS antes da conexão, então um ataque de "DNS rebinding" ainda é teoricamente possível; em produção (Vercel) não há serviços internos expostos, o que reduz o risco.

## ADR-015 — Algoritmo de planejamento por simulação dia a dia (Etapa 5)
O plano é calculado por código (`src/lib/planejamento/gerar.ts`), sem IA, percorrendo cada dia do início até a véspera da prova. A fase do dia depende dos dias que faltam: base (>90), aprofundamento (31–90), intensiva (8–30), reta final (3–7), revisão leve (2) e véspera (1). Em cada dia de estudo: primeiro revisões vencidas (no máximo 40% do tempo, sempre deixando espaço para uma bateria), depois baterias de 10 questões em quantos assuntos couberem (45 min cada), variando as disciplinas. Assuntos novos seguem prioridade (análise de incidência ou peso do edital) e domínio estimado; depois que o edital é percorrido, entram baterias de prática em rodízio, com reforço para assuntos fracos. Na reta final só entram assuntos novos de prioridade muito alta. Se o dia tem menos de 45 min, programa 1 bateria e avisa. Cobertura (priorizados, reduzidos, não estudados), riscos e sugestões são calculados e mostrados.

## ADR-016 — Regras do plano repetidas no banco
Um gatilho em `atividades` impede atividade no dia da prova ou depois, qualquer coisa além de revisão leve/descanso nos 2 dias anteriores e revisão agendada para depois da prova. A função `criar_plano` grava a nova versão e as atividades numa única transação: se qualquer atividade violar as regras, nada muda e o plano anterior continua ativo.

## ADR-017 — Diagnóstico com autoavaliação e questões das provas do candidato
Enquanto o banco de questões (Etapa 6) não existe, o diagnóstico usa questões das provas anteriores que o candidato cadastrou, com gabarito conhecido (anuladas e sem gabarito ficam de fora), até 5 por disciplina e em assuntos diferentes. A correção é feita no servidor; o gabarito não vai para o navegador. A autoavaliação por disciplina é sempre possível. O domínio estimado mistura respostas e autoavaliação conforme o volume de respostas; nenhum assunto é dado como dominado com menos de 10 respostas e uma sessão só.

## ADR-018 — Professor com IA: Google Gemini no plano gratuito (Etapa 6)
A responsável não tem cartão de crédito. O plano gratuito da Gemini API (Google AI Studio) não pede cartão e o modelo `gemini-3.5-flash-lite` é gratuito nele, com limites por minuto e por dia. A chamada é feita só no servidor (REST `generateContent`, chave no cabeçalho `x-goog-api-key`), com saída JSON por esquema e validação antes de usar ou guardar. No plano gratuito o Google pode usar o conteúdo para melhorar os produtos dele: por isso só vai conteúdo de estudo (disciplina, assunto, banca, nível, texto da questão e a alternativa marcada), nunca nome, e-mail ou outro dado pessoal. A política de privacidade foi atualizada. O provedor fica atrás da interface `ProvedorIA` (`src/lib/ia`), então trocar de serviço não muda o resto. Até 3 tentativas só em falhas temporárias (429/5xx); chave recusada ou modelo inexistente param na hora. Sem chave, o sistema funciona sem o professor e avisa.

## ADR-019 — Provedor de IA simulado só para testes
`IA_PROVEDOR=simulado` liga uma IA falsa, sem rede e sem custo, para os testes automáticos (regra do comando mestre). Ela só é aceita quando o banco é local; com Supabase na nuvem a configuração é ignorada. Todo texto dela começa com "[SIMULADO]".

## ADR-020 — Catálogo compartilhado de questões inéditas de IA e cache
Questões geradas por IA não têm dado pessoal e ficam num catálogo compartilhado (`owner_user_id` nulo, gravado só pelo servidor), separadas por disciplina, assunto e formato. O banco exige que toda questão `inedita_ia` informe o modelo que a criou. A bateria usa primeiro as questões das provas do próprio candidato (oficiais), depois as do catálogo, e só gera novas quando faltam, o que economiza o limite gratuito. Questões reportadas deixam de aparecer para quem reportou. Toda questão mostra a origem; inédita de IA nunca aparece como oficial. Se não houver como completar 10 questões, a tela diz quantas há; nada é inventado. Explicações do assunto e dos erros ficam em cache (`cache_ia`) pela combinação de operação, modelo, versão do pedido e conteúdo. Cada pessoa tem limite de pedidos novos por dia (`IA_LIMITE_DIA`, padrão 40, e `limites_uso`); o que vem do cache não conta.

## ADR-021 — Recuperação de aprendizagem
Abaixo de 60% numa bateria (com pelo menos 5 respostas), a tela oferece a recuperação: uma atividade nova no plano atual, para hoje, ligada à original (`origem_atividade_id`), com aula da IA focada nos erros reais e nova bateria de 10 questões sem repetir as da original. No fim, a tela compara antes e depois. Nos 2 dias antes da prova o banco recusa a recuperação (só revisão leve), e a mensagem explica isso.

## ADR-022 — Aulas pela YouTube Data API oficial, dentro das políticas do YouTube (Etapa 7)
A pesquisa usa a YouTube Data API v3 (gratuita, cota de 10.000 unidades por dia por projeto; cada pesquisa gasta 100 e a consulta de detalhes gasta 1). A chave fica só no servidor, no cabeçalho. Pesquisa no assunto exato (não na disciplina inteira), em português, região Brasil, busca segura. A escolha é feita por regras, sem IA: só vídeos públicos, fora de transmissão ao vivo, entre 4 e 90 minutos, com termos do assunto no título; prioridade para aulas de concurso e, no reforço intensivo, para aulas "do zero". No máximo 3 por vez, sem repetir aulas já recomendadas ou descartadas. O nome do professor não vem da API, então a tela diz "não informado" e mostra o canal; nada é inventado. Políticas do YouTube: dados da API guardados por no máximo 30 dias (a pesquisa e os dados dos vídeos são reaproveitados nesse prazo e depois atualizados ou apagados, ficando só o ID do vídeo), atribuição "Fonte: YouTube", link para os Termos do YouTube nos termos de uso e menção aos Serviços de API do YouTube e à Política de Privacidade do Google na política de privacidade. O player é carregado só quando a pessoa clica em "Assistir aqui" (youtube-nocookie, sem reprodução automática). Limite por pessoa: `YOUTUBE_LIMITE_DIA` (padrão 5 pesquisas novas por dia).

## ADR-023 — Aula no cronograma e comparação antes/depois
A aula pode virar atividade `reforco_aula` do plano de hoje, com o tempo da aula reservado (o banco exige aula ligada e nenhuma bateria nessa atividade, e a regra dos 2 últimos dias continua valendo). Abrir o link não conta como assistida: só o botão "Já assisti" marca, com avaliação opcional de utilidade. Depois disso, uma bateria de 10 questões do assunto é criada; ao finalizar, o percentual entra na recomendação e a tela compara com o percentual de quando a aula foi recomendada.

## ADR-024 — Mapa mental a partir dos erros reais
O mapa é pedido à IA com os até 8 erros mais recentes do assunto (enunciado, resposta marcada, gabarito e tipo de erro) e vem em JSON validado: conceito central, ramos por tipo (regra, exceção, exemplo, erro comum, dica) e relações. É mostrado como cartões, legível no celular, sem biblioteca extra. Um hash dos erros evita gerar o mesmo mapa de novo; os anteriores ficam guardados para consulta.

## ADR-025 — Áudio com duas vozes no Gemini TTS gratuito
O roteiro (diálogo professor e aluno, até cerca de 3.800 caracteres, baseado nos erros reais) é gerado pela IA de texto e convertido em áudio pelo `gemini-3.8-flash-lite-tts`, gratuito no plano gratuito, pela Interactions API com `store=false` e duas vozes (padrão Charon e Leda). O serviço devolve WAV 24 kHz (pedir outro formato dá erro 400) e o servidor converte para 16 kHz (cerca de 3 a 6 MB por áudio), guardado num bucket privado; só o dono ouve, por link assinado de 1 hora. Só é gerado quando a pessoa pede, conta no limite diário de IA e é reaproveitado quando o conteúdo é igual. Se o serviço de voz falhar, nada é apresentado como áudio: a tela mostra o erro e o roteiro em texto. Em testes, uma voz simulada gera um WAV de silêncio, só com banco local.

## ADR-026 — Revisão espaçada adaptativa (Etapa 8)
Intervalos iniciais de 1, 7, 15 e 30 dias (`src/lib/revisao/espacada.ts`). Cada revisão é uma mini-bateria de 5 questões do assunto, começando pelas que a pessoa errou (até metade). Ao finalizar uma bateria, a próxima revisão do assunto no plano ativo é movida ou criada: abaixo de 60% volta para o dia seguinte; de 60% a 79% repete o intervalo; 80% ou mais avança, e com domínio consistente o intervalo é multiplicado por 1,5 (até 60 dias). Depois de uma bateria de estudo, a revisão só é antecipada quando o resultado foi fraco. Nunca há revisão com questões depois do terceiro dia antes da prova; o gatilho do banco (ADR-016) também garante isso. A tabela `revisoes` guarda o histórico, com uma única revisão "agendada" por assunto. Tudo é cálculo convencional, sem IA.

## ADR-027 — Simulados com questões reais disponíveis e sem correção até o fim
Tipos: por assunto, por disciplina, conjunto de disciplinas e completo. O completo usa a quantidade por disciplina do edital quando todas as disciplinas a informam; senão, distribui pelo peso e marca "distribuição estimada" (também quando a pessoa escolhe outro total). Dentro de cada disciplina, as questões vão para o máximo de assuntos, com mais questões para os de maior incidência. As questões vêm das provas da pessoa e do catálogo de inéditas (ADR-020); faltando, a IA gera para no máximo 4 assuntos por simulado (plano gratuito); se ainda faltar, completa com outros assuntos da disciplina e, por fim, o simulado sai menor e a tela diz quantas questões faltaram e onde. Uma questão por vez, sem gabarito na tela antes de finalizar (o gabarito não vai ao navegador); a resposta pode ser trocada até finalizar. Ao finalizar: análise por regras (acertos, brancos, pontuação com os pesos do edital, tempo, por disciplina e assunto, pontos fortes e fracos, recomendações), comparação com o simulado anterior, revisão das questões com gabarito e comentário, desempenho recalculado e plano de estudos recalculado automaticamente (nova versão com o motivo "Atualizado após o simulado de dd/mm/aaaa"). Nos 2 dias antes da prova não se montam simulados.

## ADR-028 — Simulado finalizado é imutável
No banco, um gatilho recusa alterar um simulado finalizado e incluir ou alterar respostas dele; políticas restritivas impedem excluir respostas e mexer nas questões de um simulado finalizado. Simulados em andamento podem ser descartados. A exclusão do concurso ou da conta continua apagando tudo em cascata. Cada questão aparece uma vez por simulado e cada simulado tem uma resposta por questão (índices únicos).

## ADR-029 — Relatórios semanais guardados uma vez
Semanas de 7 dias contadas a partir do início do treino (data de início do concurso ou do primeiro plano). Semanas completas são calculadas ao abrir a tela de relatórios e guardadas em `relatorios_semanais` (no máximo 8 por visita); depois de guardado, o relatório não é reescrito (política restritiva de atualização), para a comparação entre semanas ser estável. A semana em andamento é calculada na hora e não é guardada. As questões programadas contam só a versão do plano que valia em cada dia. O tempo de estudo é estimado (tempo nas questões mais o tempo sugerido das atividades sem questões concluídas) e a tela diz isso. Atividades não feitas não penalizam: viram recomendação de recalcular o plano, com o botão na própria tela. Gráficos em HTML e CSS com tabela acessível, cores validadas para daltonismo e valores sempre escritos.

## ADR-030 — Painel principal com dados reais (Etapa 9)
O painel (`/painel`) mostra um concurso por vez: o escolhido pela pessoa ou, por padrão, o de prova futura mais próxima. Os indicadores são calculados por código convencional (`src/lib/painel/indicadores.ts`), a partir das mesmas tabelas do plano, das baterias e dos relatórios: dias restantes, questões feitas e percentual de acertos (baterias, diagnóstico e simulados do concurso), horas de estudo estimadas (tempo nas questões mais o tempo sugerido das atividades sem questões concluídas), progresso do edital (assuntos com questões respondidas ou estudo concluído), progresso do planejamento até hoje (descanso não conta), desempenho por disciplina, situação de cada assunto pela mesma classificação de domínio (sem domínio com amostra pequena), assuntos críticos (necessita reforço, com pelo menos 10 respostas), revisões até hoje, aulas recomendadas, evolução semanal (relatórios da Etapa 8) e próximas atividades. "O que preciso estudar hoje?" lista as revisões atrasadas e as atividades do dia com o botão para começar e as marcações de situação; selos indicam revisão atrasada, assunto crítico e aula de reforço. Gráficos reaproveitam os componentes da Etapa 8.

## ADR-031 — Navegação única nas telas do concurso
Um layout em `/concursos/[id]` mostra as seções do concurso (visão geral, plano, simulados, relatórios, reforço, diagnóstico, provas, análise e conteúdo) em todas as telas, com a seção atual destacada (`aria-current`). No celular a barra rola na horizontal sem criar rolagem lateral na página. O mesmo layout confere se o concurso é da pessoa (RLS) e responde 404 antes de qualquer tela, inclusive para endereços inválidos.

## ADR-032 — Banco fechado para visitantes e índices de chaves estrangeiras (Etapa 10)
O papel `anon` (visitante sem login) perdeu todos os privilégios nas tabelas e sequências públicas, inclusive para tabelas futuras; o RLS já bloqueava, agora há duas barreiras. Funções internas de gatilho (`questao_prova_mesmo_dono`, `criar_perfil_novo_usuario`) não podem ser chamadas pela API. Todas as 31 chaves estrangeiras sem índice ganharam um, além de índices para as consultas mais usadas (atividades por plano e data, simulados por concurso, uso de IA por data, cache expirado). Um teste de integração lê o catálogo do Postgres e falha se surgir tabela sem RLS forçado, função privilegiada sem `search_path`, privilégio para visitante, chave estrangeira sem índice, bucket público ou data padrão em UTC.

## ADR-033 — LGPD: baixar meus dados e exclusão completa
"Baixar meus dados" (`/conta/exportar`) gera um JSON com todas as tabelas que têm dono, lidas com a sessão da própria pessoa (RLS), mais a lista dos arquivos dela; a exportação fica no registro de operações. Um teste garante que toda tabela com `user_id`/`owner_user_id` entra na exportação. A exclusão de conta agora apaga os arquivos em todas as subpastas dos três buckets (editais, provas e áudios); antes só a primeira pasta de dois buckets era vista. Se os arquivos não puderem ser apagados, a conta não é excluída e a pessoa é avisada.

## ADR-034 — Painel de consumo e limite de custo
`/conta/consumo` mostra, para a própria pessoa, os últimos 30 dias de uso: pedidos, novos e reaproveitados (cache), erros, tokens, tempo médio e custo por operação e por modelo, além do uso das últimas 24 h contra cada limite (IA, YouTube, pesquisa de provas). O custo aparece só quando o provedor informou dados; caso contrário a tela diz "não informado pelo provedor". O limite mensal de custo de `limites_uso` (padrão US$ 2,00) passou a ser aplicado antes de cada pedido novo à IA; no plano gratuito o custo é zero e o limite não interfere.

## ADR-035 — Limpeza do cache de IA
Ao gravar um conteúdo novo no cache de IA, as entradas vencidas são apagadas (índice parcial em `expira_em`), sem tarefa agendada. Conteúdo sem validade continua reaproveitado.

## ADR-036 — Cabeçalhos de segurança
Além dos cabeçalhos existentes, o site envia Content-Security-Policy (só o próprio site, o Supabase para dados, envios e links assinados, miniaturas `i.ytimg.com` e o player `youtube-nocookie.com`; sem plugins, sem ser embutido em outros sites) e HSTS de 2 anos. `unsafe-inline` em scripts é necessário para o Next.js sem nonce (que obrigaria renderização dinâmica de todas as páginas); `unsafe-eval` só no modo de desenvolvimento.

## ADR-037 — "Hoje" no fuso de Brasília também no banco
O padrão de `concursos.data_inicio` usava `current_date` (UTC), que depois das 21 h de Brasília já é o dia seguinte; agora usa `America/Sao_Paulo`. O formulário sempre envia a data, então pessoas reais não foram afetadas; o erro apareceu nos testes noturnos.

## ADR-038 — Questão própria apagada leva junto as respostas
As respostas, os itens de bateria e os itens de simulado de uma questão passam a ser apagados junto com ela (`on delete cascade`). Antes, uma conta com questões próprias (vindas das provas que a pessoa enviou) já respondidas não podia ser excluída, o que descumpria a LGPD. Questões do catálogo compartilhado nunca são apagadas por usuários, então o histórico de outras pessoas não é afetado.

## ADR-039 — Conta de demonstração, backup e verificação contínua (Etapa 12)
`npm run demo` (`scripts/criar-demo.ts`, executado com `tsx`) recria só a conta de demonstração. Ela é gravada pela sessão da própria conta (RLS) e usa o mesmo algoritmo de plano. As questões de Matemática são geradas por código, com gabarito calculado, e marcadas como demonstração. A senha vem de `DEMO_SENHA`. O backup semanal do banco roda no GitHub Actions com `supabase db dump`, ativado pelo segredo `SUPABASE_DB_URL`. Um segundo fluxo roda tipos, lint e testes de unidade a cada envio. Integração e navegador ficam na máquina de desenvolvimento, porque precisam do Supabase local.

## ADR-040 — Vários concursos ao mesmo tempo
O banco já separava tudo por concurso, mas a troca ficava escondida no fim do painel, e a pessoa acabou enviando o edital de um segundo concurso dentro do primeiro, o que apagou a data da prova. Agora há a tela `/concursos`, a faixa "Você está em / Trocar de concurso" em todas as telas do concurso e o botão "Continuar de onde parei" (`src/lib/concursos/continuar.ts`), que leva ao simulado ou à bateria mexida por último ou à etapa que falta. Se o concurso já tem edital lido, o envio pergunta antes se o arquivo é do mesmo concurso. O último concurso aberto fica num cookie do aparelho (só o identificador, conferido contra os concursos da pessoa). Os planos são independentes; a tela soma o tempo pendente de hoje para mostrar quando a carga passa do possível.
