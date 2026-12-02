# 0035 — Devoluções no cartão e parcelas informadas pelo extrato

> Status: Aceita · Decidido em 2026-12-02 · Última atualização: 2026-12-02

## Devolução

O cadastro de compras oferece compra ou devolução. A devolução usa `REFUND`, valor positivo e a própria fatura, sem conta bancária. Abate o total da fatura, a dívida e a despesa da categoria no mês da devolução; não vira receita. Segue o ciclo normal do cartão e não pode ser parcelada. Pode ser cadastrada sem vínculo à compra original quando o extrato não identifica esse vínculo.

A proteção de faturas pagas, versões, permissões e idempotência também se aplica à devolução. Pagar a fatura usa o total líquido e cria somente um movimento na conta. Um ciclo com saldo credor não gera depósito previsto na conta, não oferece pagamento e não transfere o crédito automaticamente a outra fatura.

## Encargos como lançamentos comuns — revisão de 2026-12-02

A pessoa rejeitou o detalhamento extra por parcela. Juros, impostos e comissões devem ser lançamentos comuns e separados no cartão, com valor, descrição e categoria próprios. Não há formulário ou caminho de escrita para capital/encargos dentro da parcela. Parcelamento uniforme e cadastro a partir de uma parcela intermediária (0034) continuam disponíveis.

O payload antigo `installmentSchedule` é rejeitado, sem convertê-lo silenciosamente em parcelas uniformes. `installmentBreakdown` deixa de ser exposto nas respostas e nas telas. A coluna nullable criada na migração publicada permanece apenas como legado inativo, sem novo preenchimento; migrações aplicadas não são reescritas. Registros legados, se houver, mantêm proteção contra redistribuição financeira. Nenhum lançamento real é apagado ou regravado por esta remoção.

## Escopo da entrega

Publicação em produção autorizada em 2026-12-02. Migração aditiva aplicada e verificada, sem alteração dos lançamentos reais. Não há importador automático de arquivos bancários.

Revisão posterior à v0.6.0: remoção do detalhamento extra solicitada explicitamente em 2026-12-02. Devoluções permanecem.
