# Contas e próximas faturas

> Última atualização: 2026-12-01
> Status: Aceita para avaliação local

## Decisão

Aplicar na mesma branch local, conforme autorização do usuário:

- Contas mostra saldos e cartões; patrimônio, bens e dívidas ficam em uma página própria acessível também pelo item Bens e dívidas no menu principal, após Contas e cartões (revisão autorizada pelo usuário).
- Cada cartão destaca a primeira fatura não paga com total positivo e vencimento a partir de hoje. O valor a pagar é o total em aberto de todos os lançamentos do ciclo, inclusive com data futura. O título usa o mês do vencimento salvo.
- Dívidas vencidas aparecem em alerta separado, com link para a mais antiga.
- Não separar lançamentos já cadastrados como “Apenas previsão”: todos integram o valor em aberto da fatura. Revisão solicitada pelo usuário em 2026-11-06.
- Limite utilizado e parcelas futuras ficam nos detalhes, mantendo a regra financeira da 0022.
- O link abre o ciclo correto pelo mês interno de referência. O total do resumo corresponde ao total nos detalhes da mesma fatura.

A apresentação substitui o ciclo em andamento descrito em 0016 e 0022. currentInvoice permanece na API por compatibilidade. Sem migração nem alteração dos registros financeiros. Sem publicação.

## Validação

Testes sintéticos da próxima fatura, vencidas, lançamentos futuros, faturas pagas e vencimento hoje. Teste React verifica links e patrimônio fora do resumo principal. Interface conferida no navegador local sem modificar dados.
## Pagamento da fatura pelo Extrato (2026-12-01)

Compras de cartão pendentes no Extrato oferecem `Marcar fatura como paga` a quem pode editar lançamentos. O atalho abre o mesmo diálogo de pagamento integral usado em Contas e cartões: nome do cartão, mês de vencimento, total completo, conta de pagamento e data. Abrir ou cancelar não registra pagamento. Não altera apenas o status da compra.

A fatura é resolvida pelo `invoiceId` salvo no lançamento, consultando a lista existente de faturas do cartão. Nunca recalcular o ciclo a partir da data da compra ou dos dias atuais de fechamento/vencimento. Usar o total completo devolvido pela API, independentemente dos filtros do Extrato. A confirmação chama a rota existente de pagamento integral; após sucesso, recarregar lançamentos, resumo, contas e cartões. Faturas já pagas, ausentes ou sem total em aberto não permitem confirmação. Erros de carregamento oferecem nova tentativa; falhas de pagamento mantêm o diálogo e a mensagem de erro.

Sem nova rota ou migração de esquema. Pagamento parcial continua fora do escopo.

## Revisão de apresentação (2026-12-01)

O atalho de pagamento no Extrato passa a existir na linha única da fatura em Movimentações da conta. Cada compra individual fica em Orçamento do mês, sem botão de quitar a fatura. Expandir a fatura mostra sua composição. Ver [0032](0032-orcamento-e-fluxo-de-caixa.md).
