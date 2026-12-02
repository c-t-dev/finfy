# 0028 — Edição de compras no cartão

> Última atualização: 2026-12-02
> Status: Aprovada

Ao editar qualquer parcela, valor e data se referem a toda a compra: valor total e data original. Escolha confirmada pelo usuário em 2026-11-06.

- O formulário carrega todas as parcelas antes de editar e apresenta o total exato.
- O total é redistribuído nas mesmas parcelas, com centavos restantes na primeira. A quantidade não muda; nenhuma parcela pode ficar sem valor.
- A data original recalcula os vencimentos das parcelas por mês, limitando o dia ao último do mês, e suas faturas. Alterar somente o valor mantém as faturas existentes.
- IDs e tags são preservados. As versões de todas as parcelas são verificadas na mesma transação para evitar sobrescrever uma edição concorrente.
- Faturas pagas de origem ou destino precisam ser reabertas antes de alterar valor ou data. Descrição, categoria e observações continuam editáveis.
- GET no endpoint da compra retorna todas as parcelas; PATCH aceita `amountMinor`, `transactionDate` e `baseVersions`. Não há migração de esquema.
## Abrir pelo Extrato (2026-12-01)

As compras exibidas dentro da fatura expandida em Movimentações da conta são clicáveis, com indicação de edição e acesso por teclado. Abrem o mesmo editor de compras de Cartões. O atalho também existe nas compras da visão Orçamento do mês. Somente membros com permissão de edição e cartão disponível recebem o controle.

O editor carrega a compra completa antes de permitir alteração, preservando a regra de valor total, data original, redistribuição nas mesmas parcelas e versões. Faturas pagas mantêm as restrições existentes. Ao salvar, recarregar a composição da fatura, lista e totais do Extrato e dados de contas/cartões. Cancelar volta à fatura sem gravar. Sem mudança de API ou esquema.

## Recorrência de compra no cartão (2026-12-02)

Quando a compra é uma ocorrência de recorrência, o editor também oferece **Editar repetição** e **Encerrar repetição**, para membros com permissão de edição. Os atalhos abrem o editor compartilhado da série, carregando sua versão atual pela identificação da recorrência. Salvar usa o endpoint da série, não o PATCH da compra. Encerrar exige confirmação e usa a versão da série; voltar não grava. Compras avulsas e leitores não recebem esses controles. Funciona tanto ao abrir pelo Extrato quanto pela fatura do cartão. Incluído na versão v0.6.2.
