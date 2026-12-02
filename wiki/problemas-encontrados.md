# Problemas encontrados

> Última atualização: 2026-12-02

## finfy — loop de login em português no localhost (2026-12-01)

A API e o banco estavam saudáveis, mas `/pt-br/sign-in` retornava 307 para a própria URL. O proxy executava novamente sobre a reescrita interna `/pt-BR/sign-in`, já com `x-next-intl-locale: pt-BR`, e o next-intl a redirecionava de volta ao prefixo público. Limpar o cache não resolveu. Correção local: quando o locale resolvido é válido e corresponde ao segmento interno, continuar a requisição sem repetir a normalização. A proteção de `/app` continua no layout autenticado. Dois testes cobrem reescrita interna, cabeçalho ausente/incorreto e rota inglesa. A rota portuguesa respondeu HTTP 200 e o formulário de login abriu no navegador. Nenhuma senha foi alterada e nada foi publicado neste trabalho.

Bugs, inconsistências e riscos observados nos testes. Úteis como lista do que **não** repetir no finfy.

## Bugs

| # | Problema | Como reproduzir | Impacto |
| --- | --- | --- | --- |
| 1 | Tag escolhida no cadastro não é salva | Registrar transação com uma tag (nova ou existente) | O corpo vai com `tags: null`; a transação fica sem tag |
| 2 | Recorrência duplica o gasto de origem | Detalhes de um gasto → Recorrências → Criar | Gera uma segunda transação no mesmo dia em vez de vincular a original |
| 3 | Gastos e saldo discordam | Após o item 2 | A cópia (`isConsolidated: false`) entra em Meus Gastos (R$ 25) mas não no saldo (−R$ 12,50) |
| 4 | Regra aplicada na transação errada | Criar regra cuja prévia lista o gasto original | Quem muda de categoria é a cópia da recorrência; o original fica igual |
| 5 | Edição de regra não reaplica | Trocar a categoria de destino com histórico ligado | Nenhuma transação muda |
| 6 | Edição de recorrência deixa a faixa de valor errada | Mudar valor de 12,50 para 15,00 | `valueBegin` fica 11,25 e `valueEnd` vira 16,50 |
| 7 | Edição "Daqui pra frente" não muda a ocorrência de hoje | Editar valor da recorrência | Ocorrência de hoje continua com o valor antigo (processo assíncrono) |
| 8 | Taxa do objetivo ignorada | Criar objetivo de Poupança/Aposentadoria | `typeGoalFee: 7.45` mas `fee: 0`; parcela mensal sem rendimento |
| 9 | Exportar planilha sem arquivo | Extrato → ícone de planilha | Gera `data:` no navegador, mas nenhum arquivo apareceu |
| 10 | Calendário abre no mês errado | Extrato → Calendário | Abre no último mês projetado, não no atual |
| 11 | Clique no dia não filtra | Calendário → clicar num dia | A lista continua mostrando todos os meses |
| 12 | Formulário perde o que foi digitado | Abrir "Registrar transação" e digitar logo | Campos preenchidos durante o carregamento são descartados |
| 13 | Campo de valor concatena | Editar um valor existente | Ctrl+A não seleciona; "1500" sobre 12,50 virou 125.015,00 |
| 14 | Rota direta volta ao Início | Abrir `/cash_flow/` pela barra de endereço | Deep link não funciona |
| 15 | 503 no primeiro carregamento | Abrir o portal | `cash-flow/chart`, `accounts`, `patrimony/composition` e `onboarding-status` às vezes respondem 503 |

## Riscos de UX

- **Apagar sem confirmação:** "Apagar transação" executa na hora. Há botões parecidos em "Apagar bem", "Excluir regra" e "Apagar" na recorrência (não testados).
- "Adicionar componentes" no painel Padrão não faz nada e não explica por quê.
- "Começar do zero" pede só um nome na barra superior, sem contexto.
- O ícone de olho nos detalhes da transação parece "ignorar", mas só esconde valores.
- Regras atingem transferências, e o seletor de categoria da regra mostra categorias internas.
- O nome do membro remove caracteres especiais sem avisar.
- Meu Clube anuncia regras de categorização como recurso pago, mas elas funcionam no gratuito.

## Inconsistências de API

- Mistura de camelCase e snake_case: `is_review`, `budget/category` (`category_id`, `year_month`, `monthly_limit`, `alert_percentage`), `workspace_id`, `smart_tilling`.
- `cutoffDate` no envio x `cutOffDate` na resposta.
- Regras: `status` enviado como `ACTIVE` e gravado como `AT`; operador `EQUALS` volta como `=`.
- Datas de bem: ISO no envio, dd/mm/aaaa na resposta.
- Campo de interface vazando: `firstCharUppercase` no corpo de criar conta.
- Português e inglês misturados nos nomes (`dataDeCriacao`, `nameBr`).
- CDN de produção servindo de um caminho `cdn-dev.../dev/`.
- A hora enviada é ignorada: o servidor grava 12:00.

## finfy — regressão do extrato (2026-10-26)

Após v0.2.2, abrir o extrato falhava com "Não foi possível carregar os lançamentos". Logs confirmaram PostgreSQL `42702`, referência ambígua a `id`. A seleção de tabela única do Drizzle removia nomes de tabelas dentro do SQL de saldo, afetando os joins da projeção e a correlação por conta. Testes anteriores compilavam expressões isoladas em SQLite e não exerciam essa transformação. Correção: identificadores explicitamente qualificados; teste das consultas completas de produção em PostgreSQL em memória, com esquema migrado e dados sintéticos. Sem conexão ao banco real.
## finfy — recarga contínua no desenvolvimento Windows (2026-10-27)

Turbopack recompilava sem alteração de fonte, com sucessivos `Compiled in 0ms` e recargas de `/en`. Contorno adotado: Webpack no desenvolvimento. Imports de mensagens por caminhos literais corrigem a resolução de exports do pacote nesse bundler. Página local voltou a HTTP 200. Causa interna do ciclo no Turbopack não determinada.

## finfy — projeções no limite usado e patrimônio (2026-10-27)

Diagnóstico na cópia local autorizado pelo proprietário: `invoiceTotals` soma todas as compras não arquivadas/não canceladas de cada fatura. O limite utilizado soma esses totais de todas as faturas abertas; o patrimônio também soma compras de todas as faturas abertas, sem distinguir ocorrências futuras de recorrência. Assim, gastos ainda projetados afetam os números apresentados como limite usado e dívida de cartão. O patrimônio pode ficar negativo antes de essas compras ocorrerem. Não houve alteração de dados neste diagnóstico.

O total da fatura exibida e o limite usado têm escopos diferentes: o primeiro é só o ciclo atual de compras; o segundo soma todas as faturas abertas. Cada cartão pode ter vencimento em um mês diferente. Os saldos das contas seguem apenas movimentos pagos, conforme o modelo atual. Pergunta encaminhada ao usuário: excluir previsões futuras do limite usado e do patrimônio, mantendo parcelas de compras já realizadas e as previsões no extrato. O usuário confirmou a separação. Correção local usa a regra da [0022](decisoes/0022-divida-realizada-e-previsoes-dos-cartoes.md): excluir compras futuras previstas e manter parcelas de compras já realizadas.
### 2026-10-27 — conexões no desenvolvimento

Recompilações locais recriavam o pool do banco porque o cache era apenas do módulo. Após várias atualizações, o banco recusava novas conexões. Cache global apenas em desenvolvimento mantém o pool entre hot reloads; reinício libera os pools antigos. Produção mantém pool por instância.

## finfy — teste de período no novo Windows (2026-11-05)

Após clone da main e instalação com lockfile congelado, `pnpm.cmd test` falhou no subteste de período do extrato (`apps/web/test/statement-progressive.test.ts:83`): esperado 2, recebido 4. Reproduzido dentro e fora do sandbox. Tipos, mensagens e OpenAPI passaram. Causa não investigada neste trabalho de instalação; nenhuma correção aplicada.

## finfy — autorização em replays e concorrência de login (2026-11-06)

Reproduzidos com dados sintéticos: vazamento de membros de outra wallet em changeMemberRole/removeMember/revokeInvite, metadados de fatura em reopenInvoice e metadados de wallet após remoção. Correções locais exigem associação ativa antes das respostas. Dez falhas simultâneas de login eram contadas como uma; incremento e bloqueio passaram a ser atômicos. Detalhes, limites e comportamento permitido de convites no [relatório](finfy/security-review.md). Sem publicação.

## finfy — corridas na troca de senha e OTP (2026-11-06)

Segunda rodada confirmou em banco descartável: login iniciado com credencial antiga cria sessão válida após troca de senha e revogação; se precisa rehash, sobrescreve a nova credencial. Também confirmado orçamento de tentativas OTP excedido por concorrência, em fluxo atualmente desativado. Correções locais implementadas: bloqueio comum e revalidação da credencial, transações para senha/sessões/auditoria, cookie após commit e consumo OTP atômico com orçamento limitado. Requisitos, impactos e limites no [relatório técnico](finfy/security-review.md#second-round-session-and-password-races-2026-11-06). Nenhuma conta real acessada ou alterada.

## finfy — teste do período dependia do mês atual (2026-11-06)

Causa da falha registrada na instalação: o teste esperava duas requisições de novembro em todo o histórico, mas em novembro já existiam duas do carregamento inicial. A asserção do retorno ao mês passou a medir o acréscimo em relação à contagem anterior. Mantém a exigência de duas novas consultas e os cenários de período inválido e entre meses. Código do produto preservado. Suíte completa passou após o ajuste.

## finfy — edição financeira de compra no cartão (2026-11-06)

O diálogo orientava apagar a compra para alterar valor/data. Hotfix local adiciona valor total e data original da compra inteira, com verificação de versões e proteção de faturas pagas. Ver decisão 0028. Publicado em produção na versão v0.3.1.

## finfy — resumo de cartão excluía lançamentos futuros (2026-11-06)

O resumo mostrava apenas 48,45 numa fatura aberta de 1.548,45 e separava 1.500 como “Apenas previsão”. Corrigido localmente: resumo e detalhes usam o mesmo total em aberto, incluindo lançamentos futuros já cadastrados. Nenhum registro financeiro alterado.

## finfy — limites na conciliação de extratos de cartão (2026-12-02)

A revisão de extrato e exportação bancária confirmou duas limitações do cadastro publicado: ausência de escrita para devoluções de cartão e parcelas obtidas somente pela divisão uniforme do total. Correção local na [0035](decisoes/0035-devolucoes-e-parcelas-do-extrato.md): devolução reduz a fatura, sem receita bancária; o detalhamento de capital/encargos inicialmente implementado foi revogado pela pessoa. Juros e impostos devem ser lançamentos comuns; não há importador automático. Nenhum dado real foi alterado.

Ao conciliar arquivos, distinguir data da realização da data-valor. A exportação pode incluir comissões no montante de cada compra enquanto o extrato as discrimina; importar ambas duplica a despesa. Pagamentos anteriores e encargos já incluídos em parcelas também exigem conciliação antes da escrita. Nenhuma escrita de dados foi feita nesta revisão.

## 2026-12-02 — detalhamento de encargos desnecessário

A funcionalidade de capital/juros/impostos por parcela, publicada na v0.6.0, foi rejeitada pela pessoa. Removida das telas, respostas e criação de compras; payload antigo é recusado. Encargos devem ser lançamentos comuns e separados no cartão. Suporte a devoluções preservado. Coluna/migração aplicada mantida como legado inativo, sem apagar ou regravar lançamentos. Ver decisão 0035.
