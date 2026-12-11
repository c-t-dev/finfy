# 0036 — Clonagem de carteiras

> Status: Aceita. Última atualização: 2026-12-11.

O dono pode clonar uma carteira em Configurações, escolhendo o nome da cópia. A carteira criada é privada, com apenas o dono. Outros papéis não podem clonar. As duas carteiras seguem independentes depois da operação.

A cópia conserva moeda, bloqueio de moeda, contas e saldos iniciais, cartões e ciclos, faturas e pagamentos, lançamentos, transferências e vínculos, devoluções, parcelas e dados de importação, recorrências e ocorrências geradas, categorias particulares e categorias ocultas, pessoas da família, tags, regras, orçamento, objetivos e depósitos, bens e dívidas. Inclui registros arquivados, para preservar referências e supressões de ocorrências. As categorias globais continuam compartilhadas pelo sistema. O layout inicial é o do dono que clonou.

Membros, convites, permissões de agentes, integrações, credenciais e histórico de auditoria original não são copiados. A nova carteira ganha seu próprio histórico de criação. Os identificadores e referências são recriados, incluindo os IDs determinísticos usados por parcelas, recorrências, orçamento e tags. Datas, valores, estados pagos e pendentes e configurações financeiras são preservados.

A API POST /api/wallets/{id}/clone usa uma transação repeatable read: os dados refletem um único instante consistente da carteira. Uma falha desfaz toda a cópia. A requisição tem IDs de destino e mutação para permitir reenvio sem duplicação. A autorização do dono é verificada inclusive nos reenvios. Ao concluir, a interface seleciona a nova carteira.

Limitação atual: carteiras com qualquer registro de anexo retornam cloneAttachmentsUnsupported. Ainda não existe contrato de cópia dos arquivos de armazenamento. O app não omite anexos nem compartilha arquivos mutáveis silenciosamente.

O histórico usa cursor composto por instante e ID para paginar eventos gravados no mesmo instante pelo clone. ISO sem ID continua aceito por compatibilidade.
