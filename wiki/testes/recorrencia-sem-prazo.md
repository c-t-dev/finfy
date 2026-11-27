# finfy — edição de recorrência sem prazo

> Última atualização: 2026-11-27

Teste manual em localhost com dados sintéticos `[TESTE]`, sem alterar lançamentos de produção.

- Criada receita avulsa paga, convertida em série mensal sem prazo pela edição.
- Na edição da série, selecionado `Uma data`, com término em 2027-02-27; salvo e reaberto para confirmar a data persistida.
- Selecionado `Sem prazo`, salvo e recarregada a página. A edição reabriu em `Sem prazo`, confirmando a remoção do término.
- Selecionar `Uma data` sem preencher o término desabilitou `Salvar`.
- Tipos, 16 testes compartilhados, 46 testes web, 998 chaves de tradução por idioma e OpenAPI passaram.

O formulário usa as traduções existentes em português e inglês. A API já aceita `endDate: null`; não há migração. A janela de geração de ocorrências continua em 90 dias, mesmo para uma série sem término.
