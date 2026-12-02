# 0014 — Registrar só as prestações por recorrência

> Status: Aceita · Decidido em 2026-10-26 · Última atualização: 2026-12-02

## Contexto

A pessoa quer registrar apenas o valor da prestação de casa, carro ou outro compromisso, sem cadastrar o bem, o saldo devedor ou os juros. Precisa informar vencimento e quando termina.

## Decisão

- Usar a recorrência existente para esses pagamentos. Não é um cadastro completo de financiamento e não altera automaticamente dívidas no patrimônio.
- No lançamento de gasto com repetição, o valor é o de cada parcela. A data é o primeiro vencimento a registrar.
- Na repetição mensal, o dia desse primeiro vencimento determina os seguintes. Nos meses sem esse dia, usar o último dia do mês; os meses posteriores retomam o dia original.
- Oferecer término sem prazo, por data ou por quantidade de pagamentos. A quantidade inclui o primeiro vencimento informado: para um contrato já em andamento, informar somente os pagamentos restantes.
- Calcular a data final pela mesma função de calendário usada no servidor, com índice quantidade menos um. Enviar a data final inclusiva em `endDate`, já suportada pela API. Não há coluna nova para a quantidade.
- Mostrar a data do último vencimento calculado. Quantidade deve ser inteira e positiva; data final não pode ser anterior à inicial.
- A geração automática inicial cobre 90 dias à frente. Navegar no Extrato estende a geração até o mês consultado, preenchendo os meses intermediários para o resultado acumulado, sempre respeitando a data final. Quantidade não significa criar toda a série imediatamente.
- O controle também se aplica às outras frequências e a ganhos recorrentes. Em ganhos, o rótulo é quantidade de lançamentos.
- Na edição de um lançamento que ainda não pertence a uma recorrência, o mesmo controle pode criar a série a partir dele. Na edição da própria recorrência, oferecer explicitamente `Repetir até` com `Sem prazo` ou `Uma data`. Selecionar `Sem prazo` remove o término existente, enviando `endDate: null`. Uma data exige término preenchido e não anterior ao início da série. Quantidade é uma conveniência de criação, não um dado persistido.

Sem mudanças no esquema. A extensão do refresh por mês está descrita abaixo. O financiamento completo e sua ligação ao bem continuam pendentes.

## Gerenciar a série pelo lançamento (2026-12-01)

Ao abrir um lançamento já recorrente no Extrato ou na Início, oferecer `Editar repetição` e `Encerrar recorrência`, com permissão de edição. Carregar o cadastro atual da série e usar sua versão para editar ou encerrar; a versão do lançamento não substitui a versão da série. O editor é compartilhado com a tela de recorrências e inclui `Sem prazo`. O encerramento exige confirmação, remove somente as pendências a partir de hoje e preserva os lançamentos pagos e passados, conforme a API existente. Sair para gerenciar a série descarta alterações ainda não salvas do lançamento; informar isso no formulário. Série ausente ou encerrada não permite editar o lançamento como se fosse a série.

## Meses futuros no Extrato (2026-12-01)

Uma série sem prazo deve aparecer no mês futuro consultado. Os 90 dias são a janela inicial, não um limite de navegação. O Extrato primeiro atualiza essa janela e depois solicita cada mês necessário até o fim do período consultado. O refresh aceita `month` opcional (`YYYY-MM`), com criação limitada a esse mês; cartões também consideram as compras do mês anterior que podem compor a fatura consultada. Não são criadas ocorrências passadas ou já excluídas. Datas além do término da série e séries encerradas são respeitadas.

As ocorrências geradas ficam pendentes, auditadas e editáveis pelo caminho de escrita existente. Consultar novamente não duplica lançamentos. Edições de série preservam e atualizam os meses futuros já materializados; encerramento continua removendo só pendências futuras. A Home exclui da simulação as datas que já têm uma ocorrência armazenada, inclusive excluída ou cancelada, evitando duplicação ou ressurgimento de valores. Intervalos personalizados são preenchidos mês a mês; a navegação cancelada interrompe as solicitações restantes. Falha de geração exibe tentativa novamente em vez de afirmar que um extrato vazio terminou de carregar.
## Alcance da edição de um lançamento recorrente (2026-12-01)

Ao salvar um lançamento recorrente, perguntar `Só este lançamento` ou `Este e os próximos pendentes`. Voltar mantém o formulário e não grava. A segunda escolha aplica somente os campos compartilhados alterados: valor, descrição, categoria e conta. Data, pagamento, tags e observações continuam individuais, como explicado na pergunta. Ocorrências anteriores à selecionada, posteriores já pagas, canceladas ou arquivadas são preservadas.

A API recebe `recurrenceScope` opcional (`THIS` por padrão, `THIS_AND_FUTURE` para propagação) no PATCH do lançamento. A propagação exige a versão atual do lançamento, acesso atual e série ativa na mesma carteira. Lançamento selecionado, modelo da série, próximas pendências e auditoria são alterados na mesma transação. Primeiro materializar com os valores antigos as datas futuras anteriores à ocorrência selecionada, inclusive meses ainda não visitados; depois atualizar o modelo para a geração posterior. A frequência e o dia original da série não mudam com essa escolha. Sem mudança de esquema.

## Exclusão pelo lançamento (2026-12-02)

Ao apagar uma ocorrência, perguntar `Apagar só este` ou `Apagar este e os próximos pendentes`. Cancelar não grava. A primeira opção mantém a série. A segunda arquiva a ocorrência selecionada e as posteriores pendentes, e limita a série à véspera da data original da ocorrência selecionada. Se for a primeira, arquiva a série. Preservar ocorrências anteriores, posteriores pagas, canceladas e já arquivadas. Em cartões, preservar compras de faturas pagas; continua proibido apagar uma compra selecionada de fatura paga. O corte usa occurrenceDate, mesmo quando a pessoa moveu a data do lançamento.

As duas APIs de exclusão aceitam recurrenceScope opcional (`THIS` padrão; `THIS_AND_FUTURE` para corte), com baseVersion atual obrigatório para corte. Acesso, carteira e série ativa são conferidos no servidor. Bloquear série antes das ocorrências; em cartões, bloquear faturas antes das compras para coordenar pagamentos. Corte, arquivamentos e auditoria usam a mesma transação e são idempotentes. Sem migração de esquema.

As confirmações de exclusão usam ações empilhadas em todas as larguras, com texto dos botões quebrável e largura limitada ao popup, para evitar rolagem horizontal.

A ação de apagar esta e as próximas pendentes usa botão outline com contorno e texto vermelhos.
