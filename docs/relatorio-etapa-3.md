# Relatório — Etapa 3: cadastro do concurso e leitura do edital

Data: 2026-12-16

## O que foi implementado
- Cadastro e edição do concurso com todos os campos do comando mestre (nome, órgão, estado, município, cargo, banca, número e data do edital, data da prova, link oficial, horas por dia, dias da semana, horário preferencial, nível inicial, se já estudou, data de início). Vários concursos por pessoa, listados no painel.
- Envio do edital em PDF (até 20 MB) para armazenamento privado por usuário.
- Leitura do texto do PDF uma única vez e interpretação sem IA: data da prova (com o trecho do edital para conferência), banca sugerida, disciplinas, assuntos, subassuntos, quantidade de questões e peso pelo quadro de provas.
- Tela "Conferir edital": escolher a data encontrada, informar outra ou marcar como indefinida; editar, incluir e remover disciplinas e assuntos.
- Alterar a data da prova ou reenviar o edital não apaga nada: mudanças de data ficam no registro de operações e os assuntos mantidos preservam o histórico.

## O que foi testado e resultado
| Conjunto | Testes | Resultado |
|---|---|---|
| Unitários (leitura do edital, datas, PDF, formulário, árvore de conteúdo, rotas, login) | 77 | Passou |
| Integração no banco e armazenamento (isolamento, conteúdo, histórico) | 30 | Passou |
| Navegador, desktop e celular | 17 | Passou |
| Tipos e lint | — | Sem erros |

Cenários do comando mestre cobertos: edital sem data definida (15), PDF inválido ou protegido (23), dois usuários e tentativa de acesso a dados de outro (24, 25, incluindo o PDF de outra pessoa e o endereço do concurso de outra pessoa, que responde "não encontrado"). Também: PDF escaneado sem texto, duas datas possíveis no edital (o sistema não escolhe sozinho), reenvio do mesmo arquivo (não reprocessa).

## O que falhou e foi corrigido
- Depois de um erro de validação, o formulário do concurso apagava o que a pessoa tinha digitado. Corrigido e coberto por teste.
- Reenviar o mesmo PDF falhava no armazenamento. Corrigido (o arquivo idêntico é reconhecido pelo hash).
- O trecho mostrado junto da data da prova trazia texto de outros itens do edital. Agora mostra só a frase da prova.

## Limitações conhecidas
- A leitura por regras funciona bem em editais com o conteúdo programático em seção própria e títulos em maiúsculas. Formatos muito diferentes exigem correção manual na tela de conferência. Ainda não foi testada com editais reais; recomendo testar com 2 ou 3 editais que você tenha.
- PDFs escaneados (imagem) não são lidos; o sistema avisa e permite cadastrar o conteúdo manualmente.
- Quando o edital tem vários cargos, as disciplinas de todos aparecem; o candidato remove as que não se aplicam.

## O que depende de configuração externa
- Nada nesta etapa. A leitura com IA para casos difíceis (opcional) depende de uma chave de IA.
