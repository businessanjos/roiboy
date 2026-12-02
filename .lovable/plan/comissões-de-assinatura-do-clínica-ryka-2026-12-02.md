# Comissões de assinatura do Clínica Ryka

## Objetivo
Criar, dentro de Vendas > Assinaturas, uma aba "Comissões" para apurar, aprovar e pagar a comissão de cada vendedor sobre o que foi recebido das assinaturas do Clínica Ryka, com painel de acompanhamento.

## Regras que você definiu
- Faixa por vendedor, conforme o total de clínicas ativas dele: 0 a 20 = 3%, 21 a 40 = 4%, 41 ou mais = 5%.
- A taxa da faixa vale para tudo o que o vendedor recebeu no mês.
- Pix: comissão inteira de uma vez, sobre o valor total da venda.
- Cartão (total ou recorrência) e boleto das vendas anteriores: mês a mês, a comissão acompanha cada pagamento recebido.
- Entram vendedores internos e externos.
- Todo o histórico é trazido; meses antes de novembro/2026 ficam arquivados, e a apuração vale a partir de novembro/2026.

## O que conferi hoje no ROY
- A leitura do RykaPay já traz, por clínica e vendedor, cada cobrança com valor, vencimento, data de pagamento e situação.
- Há cobranças pagas de agosto a dezembro de 2026 (novembro: 39 cobranças, R$ 125.916,67).
- Na leitura guardada mais recente aparecem três vendedores: Darlan Ferreira, Everton Pieri e Jonathan Marcato.
- A leitura não traz a forma de pagamento da cobrança. Nos ganhos de assinatura, o campo "Forma da Pagamento" tem hoje só "cartão recorrência" (20) e "cartão de crédito" (3).
- Não existe no ROY um cadastro de vendedor externo: o vendedor da carteira é sempre o responsável pelo negócio (as vendas dos externos estão no nome do Everton).

## Etapas

1. Forma de pagamento
   - Verificar se o RykaPay informa Pix, cartão ou boleto em cada cobrança e, se informar, passar a ler esse dado.
   - Se não informar, usar a forma registrada no ganho do negócio; vendas antigas sem registro entram como "boleto (anteriores)".
   - Em qualquer caso, o gestor pode corrigir a forma de pagamento de um lançamento, com registro de quem alterou.

2. Vendedores externos
   - Hoje as vendas dos externos entram no ROY no nome do Everton. Na aba haverá "Recebedores de comissão": você cria um nome só para pagamento (nome e contato, sem login no ROY).
   - Em cada clínica, um seletor "Comissão para" permite vincular a venda a esse nome, uma a uma ou várias de uma vez, com filtro pelas vendas do Everton.
   - A venda vinculada sai da comissão e da contagem de clínicas ativas do Everton e passa a contar para o externo, que tem a própria faixa.
   - Dá para trocar ou desfazer o vínculo; meses já aprovados não mudam. Fica registrado quem vinculou e quando.
   - No negócio, no funil, no ranking e no painel Assinaturas nada muda: o responsável continua sendo o Everton.

3. Apuração mensal
   - Para cada vendedor e mês: conta as clínicas ativas dele no último dia do mês (no mês corrente, hoje), define a faixa e aplica a taxa sobre os recebimentos do mês.
   - Cada cobrança paga vira um lançamento único (clínica, data, valor, forma de pagamento, taxa, comissão), sem duplicar ao atualizar.
   - Venda no Pix: um lançamento sobre o total da venda, no mês do pagamento.
   - Estorno ou cobrança cancelada depois de apurada gera lançamento negativo no mês em que ocorrer.
   - Atualiza junto com a leitura do RykaPay (a cada 10 minutos com a aba aberta e no botão Atualizar).

4. Fluxo de fechamento (como no clube)
   - Situações do mês por vendedor: Em apuração, Aprovada, Paga, Conciliada.
   - Ao aprovar, taxa e valores do mês ficam congelados; pagamentos que chegarem depois entram no mês seguinte.
   - Registro de quem aprovou, quem pagou, data e observação; possível desfazer a aprovação antes do pagamento.
   - Meses anteriores a novembro/2026: calculados e exibidos em "Histórico arquivado", só para consulta, fora dos totais a pagar.

5. Tela
   - Indicadores: comissão do mês, a pagar, paga, base recebida, clínicas ativas.
   - Por vendedor: clínicas ativas, faixa atual, barra de quanto falta para a próxima faixa, base, comissão e situação.
   - Lançamentos por clínica com taxa, valor, forma de pagamento e situação; abre o negócio ao clicar.
   - Gráfico da comissão mês a mês e divisão por forma de pagamento.
   - Filtros: período (com "Todo o período"), vendedor, interno/externo, forma de pagamento, situação.
   - Exportar a apuração do mês em planilha.
   - Visual no padrão do painel Assinaturas (valores em R$ 0.000,00, verde só para pago).

6. Acesso
   - Ver: quem já vê Assinaturas. Aprovar, pagar e editar: só a gestão que hoje gerencia pagamentos de incentivos.

## Detalhes técnicos
- Cálculo puro em `supabase/functions/_shared/crCommission.ts`, reaproveitando `PayPortfolio`, `isLiveOn` e a competência pela data real do pagamento; usado pela função e pelos testes.
- Tabelas novas com RLS por conta e GRANTs: `cr_commission_sellers` (externos), `cr_commission_assignments` (clínica → quem recebe), `cr_commission_periods` (vendedor + mês, ativos, taxa, base, comissão, situação, auditoria), `cr_commission_entries` (única por cobrança do RykaPay, valores em centavos).
- Gravação só pela função `cr-commission-sync` (lê a leitura da gestão em `pay_portfolio_snapshots`, não altera períodos aprovados) e por RPCs de aprovar/pagar/conciliar/desfazer protegidas por `can_manage_spiff_payments`; leitura por `can_view_pay_portfolio`.
- Aba em `SalesSubscriptions.tsx` (`?aba=comissoes`), componentes em `src/components/sales/subscriptions/commission/`, hook `useCrCommissions`.
- Testes: limites das faixas (20/21, 40/41), taxa única sobre o mês, Pix integral, cartão e boleto mês a mês, mês arquivado antes de nov/2026, lançamento sem duplicar, mês aprovado não recalcula.
- As tabelas de comissão existentes (`commission_*`) não são tocadas. Nada é publicado sem sua autorização.

## Pontos que assumi (corrija na revisão, se preciso)
- Clínicas ativas contadas no último dia do mês apurado.
- Mês aprovado não é recalculado; ajustes entram no mês seguinte.
- A clínica vinculada a um externo deixa de contar nos ativos e na comissão do Everton.

## Ideias opcionais
- Cada vendedor ver o próprio extrato de comissão.
- Aviso no ROY e no WhatsApp quando a comissão for aprovada ou paga.
- Simulador "quanto ganho ao chegar na próxima faixa".
