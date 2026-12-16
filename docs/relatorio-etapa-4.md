# Relatório — Etapa 4: pesquisa e análise de provas anteriores

Data: 2026-12-16

## O que foi implementado
- **Pesquisa automática de provas** (Brave Search API): até 3 consultas por concurso (cargo, órgão, banca), prioridade para sites de bancas e órgãos públicos, descarte de sites pagos, cache de 30 dias e limite diário por pessoa. Os resultados aparecem como sugestões; a pessoa confere o link e confirma. Sem a chave configurada, a tela avisa e nada é simulado.
- **Cadastro de provas anteriores**: por PDF enviado pela pessoa ou baixando o PDF do link da sugestão. Campos: nome, ano, banca, órgão, cargo, link, e se é do mesmo cargo, órgão ou área. A relevância (1 a 5) é calculada a partir disso. Meta de 10 provas, com avisos quando há menos, bancas misturadas ou mais que 10.
- **Leitura das questões** do caderno (múltipla escolha e certo/errado, estilo Cebraspe), separando enunciado e alternativas e identificando a seção (disciplina).
- **Gabaritos preliminar e definitivo**: o definitivo prevalece; questões alteradas e anuladas ficam marcadas. Sem gabarito, a resposta fica "desconhecida". Nenhum gabarito é inventado.
- **Classificação por assunto** do edital (por regras, sem IA), com tela para revisar cada questão e corrigir o assunto.
- **Análise de incidência** por disciplina e assunto: frequência nas provas (ponderada por relevância e recência), participação na disciplina, peso no edital e proximidade da prova. Mostra prioridade (muito alta, alta, média, baixa), confiança da amostra e avisos. Gráfico de barras com versão em tabela. Cada cálculo fica salvo no histórico.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (inclui extração de questões, gabaritos, classificação, relevância, incidência, busca, download seguro, PDFs de prova) | 137 | Passou |
| Integração no banco e armazenamento (inclui isolamento das provas, questões, classificações e análises) | 44 | Passou |
| Navegador, desktop e celular (inclui prova com gabaritos, revisão, análise, acesso de outra pessoa) | 20 | Passou |
| Tipos e lint | — | Sem erros |

A pesquisa real na web não foi testada (os testes usam respostas simuladas, sem custo), porque ainda não há chave configurada.

## O que falhou e foi corrigido
- Gabaritos de uma página eram confundidos com PDF escaneado (pouco texto). Agora gabaritos têm um limite mínimo próprio, e um PDF escaneado de verdade continua sendo detectado.
- A página de análise não mostrava o resultado calculado (consulta com nome de coluna errado). Corrigido e coberto pelo teste de navegador.
- Leitura de questões: alternativas na mesma linha, itens Cebraspe sem pontuação e números soltos no texto (R$ 200,00, 15%) confundidos com novas questões. Corrigidos com testes.
- Na tela do celular, a tabela de prioridades ficava cortada; agora mostra as colunas principais.

## Limitações conhecidas
- A leitura de questões e gabaritos funciona com PDFs de texto em formatos comuns. Provas com duas colunas, imagens ou formatação muito diferente podem precisar de correção manual. Ainda não foi testada com provas reais; recomendo testar com 2 ou 3 provas e gabaritos oficiais.
- A classificação por palavras-chave erra em questões ambíguas; por isso a tela de revisão permite corrigir.
- Com poucas provas, quase todos os assuntos que apareceram ficam com prioridade alta. A confiança aparece como "baixa" e a tela avisa.
- PDFs escaneados não são lidos (sem OCR).

## O que depende de configuração externa
- **Chave da Brave Search API** (`BRAVE_SEARCH_API_KEY`) para a pesquisa automática. Há crédito gratuito mensal (cerca de 1.000 pesquisas); depois cobra por uso. Sem a chave, tudo funciona por envio de PDF.
