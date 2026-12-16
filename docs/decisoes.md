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
