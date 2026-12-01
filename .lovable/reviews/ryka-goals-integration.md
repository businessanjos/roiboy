# Integração pendente: metas e faturamento do Clínica Ryka

## Conferido no código atual do sistema de origem
`expose-clients-api` disponibiliza cadastro, contratos e uso. Não exporta faturamento, metas ou valores por unidade. Alterações nesse projeto precisam ser realizadas no próprio Clínica Ryka; seu checkout aqui é somente leitura.

## Contrato proposto para o envio já disponível no ROY
O POST autenticado `clinica-ryka-api?action=report_client_stats` já recebe `client_id` (ID do cliente ROY), `period_month` (YYYY-MM-01), `revenue_brl`, `patients_count` e `raw`. Não trocar o ID ROY pelo ID da clínica e não vincular filiais por nome ou por relacionamentos pessoais.

Metas e unidades propostas em `raw`:
```json
{
  "version": 1,
  "goal_brl": 100000,
  "units": [
    { "id": "id-estavel-da-unidade", "name": "Matriz", "revenue_brl": 60000, "goal_brl": 70000 },
    { "id": "id-estavel-da-filial", "name": "Filial", "revenue_brl": 20000, "goal_brl": 30000 }
  ]
}
```
Os números acima são exemplos do contrato, não dados reais. `revenue_brl` externo é o consolidado oficial; unidades são detalhamento, nunca outra parcela somada a ele. Campos ausentes não viram zero. O ROY não recalcula nem altera metas da clínica.

## Ainda necessário no Clínica Ryka
- Expor ou enviar os valores oficiais por mês e unidade usando sua própria regra de faturamento, incluindo cancelamentos, exclusões de produtos e a modalidade da meta.
- Confirmar o consolidado quando há meta geral e metas de filiais: não somar a meta geral com suas partes.
- Definir identificação estável de unidades, vínculo ao cliente ROY, horário da atualização e correções de meses anteriores.
- Homologar ao menos um caso real com filial antes de alimentar ficha e dashboards.

## Entrega no ROY
A área de Metas & faturamento lê somente `client_ryka_stats` de origem Clínica Ryka, por conta e competência e intersecta a carteira existente de Checkpoints. Nunca usa metas manuais de `client_clinic_goals` como se fossem importadas. RoyZapp abre sobre a lista; não há mensagem pronta, envio automático nem confirmação ao simplesmente abrir. O check explícito gera um contato manual no histórico existente, marcado pela competência, e mantém o chat aberto.

## Pendências
Importação automática e indicadores na ficha/dashboards dependem da disponibilização e homologação dos dados no Clínica Ryka. Nenhuma integração, meta, contrato ou permissão foi alterada para contornar essa dependência.