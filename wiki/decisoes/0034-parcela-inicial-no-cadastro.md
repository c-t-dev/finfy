# 0034 — Cadastrar a partir de uma parcela intermediária

> Status: Aceita · Decidido em 2026-12-02 · Última atualização: 2026-12-02

A compra parcelada permite informar a parcela inicial a registrar e o total, como 2 de 6. A data continua sendo a original da compra; a posição mensal é calculada a partir dela, preservando a política de cobrança do cartão ou da própria compra. Criar somente parcelas 2 a 6; não recriar lançamentos ou pagamentos anteriores.

A API recebe paidInstallments como quantidade anterior à parcela inicial (2 de 6 envia 1). Deve ser inteiro, não negativo e menor que o total. As parcelas restantes preservam installmentNumber e installmentTotal originais. O total é dividido por todas as parcelas; somente os valores das restantes entram no novo cadastro. Isso não calcula juros bancários.

Guardar nas transações imported_paid_installments, original_purchase_date e original_purchase_amount_minor. Esses metadados mantêm o total e data corretos no editor e permitem calcular dívida já comprometida mesmo sem uma linha 1/N. O cadastro não altera faturas históricas ou o saldo da conta. Edição financeira de um plano importado com parcelas já pagas é bloqueada; texto, categoria e notas continuam editáveis. Não reabrir faturas históricas para importar.

A criação da compra também permite sobrescrever installmentFirstDueMonths para esta compra, sem mudar outros lançamentos ou a configuração do cartão. A tela mostra a primeira cobrança a registrar e explica o corte do histórico. Sem inferir datas reais não fornecidas; datas estimadas precisam ser identificadas nas notas.
