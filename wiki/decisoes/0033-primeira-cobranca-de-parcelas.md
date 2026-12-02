# 0033 — Primeira cobrança de parcelas por cartão

> Status: Aceita · Decidido em 2026-12-02 · Última atualização: 2026-12-02

## Decisão

Separar o mês do orçamento da primeira cobrança de compras parceladas. A configuração do cartão oferece ciclo normal (padrão) ou primeiro vencimento N meses após o mês da compra (1 a 12). Para o Fatia do ActivoBank, escolher 2 meses; outros cartões, como Universo, mantêm a configuração própria, sem inferência pelo nome do cartão. A regra se aplica somente a compras novas com mais de uma parcela. Compras à vista e recorrências simples continuam no ciclo normal.

A primeira parcela consome orçamento no mês da compra; seguintes, mês a mês. Com regra 2 e compra em dezembro, a primeira fatura vence em fevereiro no dia cadastrado. Compras continuam comprometendo o limite desde a compra. O pagamento é movimento da conta e não duplica orçamento.

Salvar a regra em cada parcela como snapshot. Alterar o cartão não move compras existentes; editar a data de uma compra mantém sua regra original. Compras antigas sem snapshot continuam no ciclo normal. A tela de compra mostra a primeira cobrança prevista. Juros, impostos e comissão do banco não são calculados automaticamente.

## Dados e API

Adicionar installment_first_due_months nullable em credit_cards e transactions, sem regravar dados existentes. Null significa ciclo normal; valores de 1 a 12 determinam o mês de vencimento relativo à data de orçamento da parcela. A API de cartões recebe e devolve installmentFirstDueMonths. A alteração dessa regra é financeira e exige versão atual. Criação e edição preservam as regras existentes de fatura paga e transação atômica.

## Fonte

[ActivoBank — Fatia](https://www.activobank.pt/fatia), consultado em 2026-12-02: primeira prestação dois meses depois, no dia de pagamento escolhido. Não foi inferida nem alterada a configuração de qualquer cartão real.

Migração de produção: 0008_dusty_misty_knight, gerada contra o esquema da main. O workspace de desenvolvimento contém módulos adicionais não publicados e usa sua própria sequência de migrações; ao integrar esses módulos, reconciliar e renumerar migrações antes de publicar.
