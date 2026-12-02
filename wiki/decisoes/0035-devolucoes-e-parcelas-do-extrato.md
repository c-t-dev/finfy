# 0035 — Devoluções no cartão e parcelas informadas pelo extrato

> Status: Aceita · Decidido em 2026-12-02 · Última atualização: 2026-12-02

## Devolução

O cadastro de compras oferece compra ou devolução. A devolução usa `REFUND`, valor positivo e a própria fatura, sem conta bancária. Abate o total da fatura, a dívida e a despesa da categoria no mês da devolução; não vira receita. Segue o ciclo normal do cartão e não pode ser parcelada. Pode ser cadastrada sem vínculo à compra original quando o extrato não identifica esse vínculo.

A proteção de faturas pagas, versões, permissões e idempotência também se aplica à devolução. Pagar a fatura usa o total líquido e cria somente um movimento na conta. Um ciclo com saldo credor não gera depósito previsto na conta, não oferece pagamento e não transfere o crédito automaticamente a outra fatura.

## Parcela conhecida

Além da divisão uniforme, permitir informar capital, juros, impostos e comissões por parcela, mantendo número/total, capital original e data original. O total da linha é a soma dos componentes. A soma do capital informado não pode superar o original. O registro das parcelas anteriores continua dispensado, conforme 0034.

`installmentSchedule` contém parcelas consecutivas a partir de `paidInstallments + 1`; pode terminar antes do total do plano. A interface pede a última parcela conhecida e explica que as seguintes não serão criadas nem estimadas. Não calcular uma tabela de amortização nem juros futuros a partir de um único extrato. Relatórios de dívida e previsões incluem somente valores cadastrados; um cadastro parcial não representa o saldo devedor completo do financiamento.

O objeto `installment_breakdown` nullable guarda os quatro componentes em cada transação; `amount_minor` guarda sua soma. Usar os metadados de 0034 para preservar o capital/data originais mesmo sem a primeira parcela. O extrato e a fatura exibem os componentes. O editor protege total/data desses planos para não redistribuir valores explicitamente informados; texto, categoria e notas continuam editáveis. Para corrigir valores antes do pagamento, arquivar e recadastrar o plano.

## Escopo da entrega

Publicação em produção autorizada em 2026-12-02. Migração aditiva aplicada e verificada, sem alteração dos lançamentos reais. Não há importador automático de arquivos bancários.
