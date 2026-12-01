# Títulos de faturas pelo vencimento

> Última atualização: 2026-12-01
> Status: Parcialmente substituída pela [0032](0032-orcamento-e-fluxo-de-caixa.md)

## Regra atual

- O título da fatura e a identificação do pagamento usam o mês e ano do vencimento salvo.
- O ciclo de referência interno continua sendo o fechamento. IDs, rotas, vínculos e datas existentes permanecem.
- Orçamento do mês, orçamento, categorias e alertas usam a compra/parcela no seu mês; primeira parcela no mês da compra. A antiga alocação desses gastos pelo vencimento foi substituída pela 0032.
- A visão Movimentações da conta mostra uma fatura não paga como saída prevista no vencimento. Depois do pagamento, mostra somente a saída efetiva na data escolhida. O orçamento não conta o pagamento como novo gasto.
- Limite utilizado e dívida realizada seguem a 0022; cartões e próximas faturas seguem a 0023.

Sem migração. `statementDate` das compras agora acompanha a data da compra/parcela; a previsão de caixa continua usando o vencimento salvo, sem recalculá-lo a partir das configurações atuais do cartão.
