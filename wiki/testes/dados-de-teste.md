# Dados de teste na conta

> Última atualização: 2026-12-01

## finfy local — recorrência de receita (2026-11-27)

Em 2026-12-01, essa base de testes foi substituída por uma cópia solicitada de produção. Os itens sintéticos abaixo permanecem no volume antigo PostgreSQL 17 `finfy_db-data`, preservado como backup, e não na base ativa restaurada.

Conta sintética local `[TESTE] Recorrência local`, sem alterações em produção.
Wallet `[TESTE] Recorrência`, conta `[TESTE] Conta recorrência` com saldo inicial zero.
Receita `[TESTE] Receita avulsa`, EUR 100,00, paga em 2026-11-27, categoria Salário.
Criada sem repetição e convertida pela edição em recorrência mensal sem término.
Os dados permanecem no PostgreSQL local para inspeção; não foram apagados.

Itens criados na conta de teste e que ainda existem (até onde se sabe). Quem apagar um item remove a linha daqui. Botões de apagar agem sem confirmação.

Ordem sugerida para apagar: primeiro recorrência e regra (continuam gerando e mudando lançamentos), depois o cartão antes da conta.

| Item | Tipo | Onde fica |
| --- | --- | --- |
| [TESTE] Lanche (mensal, dia 25, R$ 15) | Recorrência | Extrato → ícone de recorrências |
| [TESTE] (descrição similar → TESTE Hobby) | Regra | Avatar → Regras de transação → Gastos |
| [TESTE] Lanche, R$ 12,50, 2026-10-25 (gerada pela recorrência) | Transação | Extrato |
| [TESTE] Freela, ganho de R$ 500, 2026-10-25 | Transação | Extrato |
| [TESTE] Transferência, R$ 100, Carteira → Nubank (2 lançamentos) | Transação | Extrato |
| [TESTE] Geladeira, 3x R$ 100 (out, nov, dez/2026) | Transação | Extrato |
| [TESTE] Reserva (meta R$ 10.000, com depósito de R$ 250) | Objetivo | Objetivos |
| [TESTE] Notebook | Bem | Meus Bens |
| TESTE Maria | Membro | Membros |
| [TESTE] Cartão (Visa, ligado à [TESTE] Conta) | Cartão | Início → Cartões de Crédito |
| [TESTE] Conta | Conta | Início → Contas Bancárias |
| R$ 500 em Casa (out/2026) | Limite | Meus Gastos → Casa |
| TESTE Hobby | Categoria | Avatar → Categorias |
| TESTE Jardim (em Casa) | Subcategoria | Avatar → Categorias → Casa |
| teste | Tag | Seletor de tags do formulário de transação |
| TESTE Painel (2 componentes) | Painel | Seletor de painéis na barra superior |

Já apagado: a transação original "[TESTE] Lanche" (apagada sem querer em 2026-10-25, porque o botão não pede confirmação).
