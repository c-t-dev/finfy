# 0032 — Orçamento separado do fluxo de caixa

> Status: Aceita · Decidido em 2026-12-01 · Última atualização: 2026-12-01

## Contexto

Uma compra no crédito consome orçamento, mas não retira dinheiro da conta no momento da compra. A regra anterior usava o vencimento da fatura também para orçamento e gastos, misturando as duas visões. O usuário aprovou separar esses momentos e definiu que parcelas consomem orçamento mês a mês, com a primeira no mês da compra.

## Decisão

| Visão | Data e efeito |
| --- | --- |
| Orçamento do mês | Compra no mês da compra. Cada parcela usa a sua data mensal já armazenada, começando na compra. Receitas e despesas comuns continuam pela data do lançamento. |
| Orçamento, categorias, alertas e receitas x despesas da Home | Mesma competência dos gastos; pagamento de fatura e transferências não geram outra despesa. |
| Movimentações da conta | Entradas e saídas efetivas ou pendentes da conta, com transferências e pagamentos de cartão. Compras individuais de cartão não são movimentos de caixa. |
| Fatura não paga | Uma saída prevista pelo total completo, no vencimento salvo. Uma linha por fatura, com compras expansíveis e confirmação para registrar pagamento integral. |
| Fatura paga | A projeção some e fica apenas o pagamento efetivo, na data e conta escolhidas. Reabrir faz o inverso. |
| Dívida do cartão | Compra realizada aumenta dívida, respeitando a regra de dívida realizada e parcelas futuras da 0022. Não muda por esta revisão. |

O Extrato oferece `Orçamento do mês` e `Movimentações da conta`. Na primeira, o terceiro total é o resultado do orçamento do período, sem confundir com saldo. Na segunda, é o saldo acumulado previsto da conta, mantendo a fórmula da 0018. Cabeçalho fixo e rolagem somente da lista continuam.

A visão se chama Orçamento do mês porque reúne receitas, despesas e resultado; receitas não são gastos. Filtros de categoria e tags ficam na visão de orçamento. Movimentações oferece conta e busca; a fatura é localizada pelo nome do cartão. Seu total não é reduzido pelos filtros de compras. Faturas já pagas não aparecem novamente como previsão. Compras expansíveis são uma consulta dos itens da fatura, não uma segunda saída de caixa.

## Implementação

Sem migração de esquema nem regravação de transações. As datas mensais das parcelas já existem. Leituras de lançamentos recebem `view` opcional: `BUDGET` (padrão) ou `CASH_FLOW`. A resposta de caixa pode incluir `invoices`, separadas das transações reais. `statementDate` passa a representar a data de compra/parcela na visão de orçamento. Os totais acumulados da API continuam sendo de caixa; o cliente usa resultado do período na visão de orçamento.

Projeções de recorrências na Home também separam `date` (orçamento) de `cashDate` (vencimento do cartão). Uma compra pode consumir orçamento no último mês visível e ter saída de caixa prevista depois do intervalo.

Substitui a parte de competência de compras da 0016; títulos de faturas continuam pelo vencimento e referências internas pelo ciclo de fechamento. Complementa as decisões 0018 e 0023.

## Carregamento do período (2026-12-01)

Ao trocar o mês ou período, o Extrato aguarda todas as etapas de geração das recorrências antes de consultar lista e totais. Durante a preparação mostra carregamento; falhas oferecem nova tentativa. Depois, lista e totais carregam de forma independente. Isso evita mostrar primeiro apenas faturas existentes e valores parciais.
