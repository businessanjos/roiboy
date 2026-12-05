# Corrigir os totais do servidor MCP do ROY ETERNUM

## Objetivo

As ferramentas de análise passam a devolver totais do período inteiro, calculados no banco com os mesmos filtros e o mesmo acesso do usuário. O `limit` corta apenas a lista. Nada muda para quem já está conectado: mesma URL, mesmo login OAuth, mesmos nomes de ferramentas e parâmetros, mesmos padrões. Tudo continua somente leitura.

## O que foi conferido no código e no banco

O problema está confirmado em 10 das 12 ferramentas: o resumo é montado em cima das linhas devolvidas, depois do `limit`.

| Ferramenta | Situação hoje | Volume real que o limite esconde |
| --- | --- | --- |
| sales_deals | resumo e por_estagio só da página (máx. 500) | 4.463 negócios criados em 2026 |
| telephony_calls | resumo e por_vendedor só da página (máx. 500) | 47.083 ligações em 2026 |
| financial_overview | a_receber, a_pagar, saldo_previsto, por_status só da página (máx. 300) | 2.180 lançamentos em 2026 |
| tasks_overview | atividades, concluídas, vencidas só da página (máx. 300) | 44.875 tarefas |
| client_success_activity | checkins, acompanhamentos, por_canal só da página (máx. 300) | 4.425 check-ins em 2026 |
| zapp_messages | total, recebidas, enviadas só da página | depende da conversa |
| zapp_conversations | total é o tamanho da página (máx. 200) | 5.033 conversas |
| marketing_overview | projetos, orçamentos, tarefas, conteúdos só da página | por bloco |
| events_overview | resumo só da página; participantes e custos cortados em 1.000 linhas somando todos os eventos | 115 eventos |
| hr_overview | colaboradores, ativos, por_departamento, férias, admissões, desligamentos só da página | 129 colaboradores |
| sales_goals_commissions | metas_total e comissoes_resumo só da página | 423 lançamentos de comissão |
| clients_portfolio | já tem total real e `offset`; os campos de contrato são declaradamente "nesta_pagina" | falta só o total de contratos da base filtrada e os campos padronizados |

Todas as tabelas envolvidas têm RLS ligada; `deals` tem 4 políticas restritivas (`can_view_deal` e acesso por funil). `won_at`, `lost_at` e `stage_changed_at` existem em `deals` como data com fuso.

## Como será feito

```text
handler da ferramenta
  ├─ requireSector (igual a hoje)
  ├─ RPC de resumo  -> count/sum/group by no banco, mesmos filtros, sem limit
  └─ consulta da lista -> mesmos filtros, order estável, range(offset, offset+limit-1)
```

1. Funções de resumo no banco, uma por ferramenta, como `SECURITY INVOKER`: rodam como o usuário conectado, então a RLS, a conta e a visibilidade de negócios valem também para os totais. Cada função confere `user_has_sector_access` do próprio usuário e devolve vazio se não houver acesso. Só leitura, sem tabela nova e sem alterar política existente.
2. Um único ponto para montar filtros em cada ferramenta, usado pela lista e passado à função de resumo, para os dois nunca divergirem.
3. Lista paginada com `offset` e ordenação estável (campo de data atual + `id` como desempate), para as páginas não repetirem nem pularem itens.

### sales_deals

- `resumo` e `por_estagio` vêm do banco, sobre todos os negócios que casam com período, status, busca e acesso.
- Campos novos: `total_no_periodo`, `devolvidos`, `truncado`, `proximo_offset` (null quando acabou), `filtro_data`.
- Parâmetros novos, todos opcionais:
  - `offset` (padrão 0)
  - `date_field`: `created_at` (padrão), `won_at`, `lost_at`, `stage_changed_at`
  - `somente_resumo` (padrão false): sem `negocios`, portanto sem e-mail e telefone
- Sem os parâmetros novos, a lista `negocios` é a mesma de hoje; só chegam os campos a mais e o resumo correto.
- Descrição atualizada: totais do período inteiro, lista pode vir cortada (`truncado`), e "vendas do período" normalmente é `date_field=won_at` com `status=won`.

### Demais ferramentas

| Ferramenta | Totais que passam para o banco | Paginação |
| --- | --- | --- |
| telephony_calls | total, atendidas, taxa, tempo total, duração média, por_vendedor | `offset` + campos padrão |
| financial_overview | lançamentos, a_receber, a_pagar, saldo_previsto, conciliados, por_status | `offset` + campos padrão |
| tasks_overview | atividades, concluídas, vencidas | `offset` + campos padrão |
| zapp_messages | total, recebidas, enviadas | `offset` + campos padrão |
| zapp_conversations | total | `offset` + campos padrão |
| events_overview | eventos, participantes, custo realizado; números por evento sem o corte de 1.000 | `offset` + campos padrão |
| client_success_activity | checkins, acompanhamentos, por_canal | `offset`, com os quatro campos por bloco |
| marketing_overview | projetos, orçamentos, tarefas, concluídas, conteúdos, publicados | `offset`, por bloco |
| hr_overview | colaboradores, ativos, por_departamento, férias, admissões, desligamentos | `offset`, por bloco |
| sales_goals_commissions | metas_total, comissoes_resumo | `offset`, por bloco |
| clients_portfolio | acrescenta total e valor de contratos da base filtrada | já tem `offset`; ganha os campos padrão ao lado de `paginacao` |

Nas ferramentas com mais de uma lista, os quatro campos vêm dentro de `paginacao`, um conjunto por bloco, porque cada bloco tem seu próprio total. Todas as descrições passam a dizer que os totais valem para o período inteiro e que a lista pode vir cortada.

### Dois pontos de compatibilidade decididos

- Em `zapp_conversations` e `zapp_messages`, o campo `total` passa a ser o total real do filtro; o tamanho da página fica em `devolvidos`. É a correção pedida, mas muda o significado de um campo existente.
- `por_estagio` passa a vir ordenado por quantidade de negócios (hoje a ordem depende da página).

## Testes

- Banco em memória com RLS, no padrão dos testes já existentes do projeto: resumo de `sales_deals` idêntico com limit=1 e limit=500; `date_field=won_at` muda o conjunto; usuário sem acesso ao setor ou ao funil recebe totais sem esses negócios.
- Paginação: seguir `proximo_offset` até null soma `total_no_periodo`, sem id repetido nem faltando.
- `somente_resumo=true`: nenhuma chave de e-mail ou telefone na resposta.
- Sem `date_field`: lista igual à atual.
- "Resumo igual com limit pequeno e grande" em todas as ferramentas da tabela acima.
- Conferência dos totais das funções contra contagens diretas no banco real.

## Ordem de execução

1. Criar as funções de resumo (migração de leitura, sem tocar em dados nem políticas), seguindo a pasta de migrações que o projeto usa hoje.
2. Ajustar `sales_deals` e seus testes.
3. Ajustar as outras 11 ferramentas e seus testes.
4. Regenerar o manifesto do MCP e conferir que nomes de ferramentas e parâmetros antigos seguem iguais.
5. Entregar o relatório: quais ferramentas tinham o problema, o que mudou em cada uma e o resultado limit=1 contra limit=500 no `sales_deals`.
6. Publicação: o servidor MCP só passa a servir a versão nova depois de publicar o app. Não publico sem autorização; até lá, os conectores continuam com a versão atual.

## Limite do que consigo provar antes de publicar

O teste limit=1 contra limit=500 roda no banco em memória e as funções são conferidas no banco real. A chamada pelo conector de verdade só é possível depois da publicação; faço essa conferência final assim que você autorizar publicar.

## Detalhes técnicos

- Arquivos: `src/lib/mcp/tools/*.ts`, `src/lib/mcp/helpers.ts` (helper de paginação e de campos padrão), `src/lib/mcp/index.ts` (versão 1.1.0 e instruções), nova migração com as funções `mcp_*_summary`, testes em `src/lib/mcp/__tests__/`.
- Parâmetros novos com `.optional()`; os existentes ficam exatamente como estão (obrigatórios e anuláveis), sem troca de SDK.
- Funções `STABLE`, `SECURITY INVOKER`, `search_path` fixo, `EXECUTE` só para `authenticated`; retorno em `jsonb`.
- `supabase/functions/mcp/index.ts` é gerado; não é editado à mão nem implantado fora da publicação.
- A lista de e-mails do RH e `requireSector` não mudam.

## Ideias opcionais (fora deste pedido)

- `somente_resumo` também em `telephony_calls` e `zapp_conversations`, que devolvem telefone.
- `date_field` em `tasks_overview` (prazo ou conclusão).
