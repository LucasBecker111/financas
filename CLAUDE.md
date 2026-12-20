@AGENTS.md

# Finanças — regras do projeto

## Escopo
- App de finanças pessoais de uso exclusivo do dono, com as contas dele. Não é multi-cliente nem produto.

## Regras contábeis
- **Regime de caixa**: o lançamento conta no mês em que o dinheiro sai ou entra de fato.
- **Sinal dos valores**: positivo = entra dinheiro/crédito; negativo = sai dinheiro/despesa. Compra no cartão é negativa.
- **Cartão de crédito**: a compra entra no mês de **vencimento da fatura**, calculado pela data da compra e pelos dias de fechamento e vencimento do cartão:
  - compra **até o dia de fechamento, inclusive** → fatura que fecha neste mês (ex.: fechamento dia 25, compra dia 25 → fatura atual; compra dia 26 → fatura seguinte);
  - o mês do lançamento é o mês do **vencimento** dessa fatura: se o dia de vencimento for maior que o de fechamento, vence no mesmo mês do fechamento; senão, no mês seguinte;
  - em meses mais curtos, um dia de fechamento/vencimento que não existe (ex.: 30 em fevereiro) vira o último dia do mês.
  - Implementação: o **banco** calcula a fatura e o `mes_caixa` de todo lançamento (gatilho `lancamentos_definir_mes_caixa`, função SQL `vencimento_fatura`). `src/lib/fatura.ts` tem a mesma regra para telas e prévias; o teste `supabase/tests/fatura-sql.test.ts` garante que as duas concordam. Mudou a regra? Mude as duas.
  - **Compra movida à mão** (`fatura_manual = true`): fica na fatura escolhida; o recálculo não mexe nela.
  - **Mudou o dia de fechamento/vencimento do cartão**: o banco recalcula as faturas das compras (menos as movidas à mão).
- **Cartão adicional** (ex.: o da Deborah, final 9622 no Caixa 4757): é um cartão próprio no app (`cartoes.titular_id` + `final`), com faturas separadas, para cada um controlar o seu. Usa sempre os dias e a conta de pagamento do titular (o banco copia e propaga). Na importação, compra cujo final (`creditCardMetadata.cardNumber`) é de um adicional vai para ele; outros finais ficam no titular. No banco é **uma fatura só**: o pagamento fica no titular e a situação (paga/atrasada…) é do grupo, titular + adicionais (`comSituacaoGrupo` em `src/lib/faturas.ts`, com testes); somas de "a pagar" contam o grupo uma vez, no titular. Cadastro em Contas e cartões.
- **Parcelas**: uma parcela por fatura. A parcela 1 vai para a fatura da data da compra e cada parcela seguinte para a fatura do mês seguinte. Centavos que sobram da divisão ficam na primeira parcela. Cada parcela é uma linha, ligadas por `compra_id`; editar/excluir pode valer para "só esta", "esta e as próximas" ou "todas".
- **Estorno**: é um lançamento **positivo** no cartão, na fatura em que o estorno aparece.
- **Pagamento de fatura**: lançamento na conta (`tipo = 'pagamento_fatura'`, negativo, ligado ao cartão e ao vencimento pagos). Diminui o saldo da conta, mas **não entra em receitas/despesas** (as compras já contaram no mês do vencimento). Mesmo para `transferencia`. Regra em `src/lib/lancamentos.ts` (`contaNoResultado`).
- **Importação do banco (Pluggy / Meu Pluggy)** — `src/lib/pluggy/` (tradução em `mapear.ts`, com testes):
  - **Fatura informada pelo banco vale sobre o nosso cálculo** (decisão do dono). Prioridade: escolhida à mão > informada pelo banco (`fatura_do_banco`) > cálculo pela data da compra.
  - Sinal pelo tipo do Pluggy: `DEBIT` = negativo, `CREDIT` = positivo (conta e cartão). Datas em Brasília; meia-noite UTC é data pura.
  - Parcela: uma linha por parcela, `data` = data original da compra, parcelas ligadas por `compra_id` (agrupadas por cartão + data + nº de parcelas + descrição).
  - O banco só manda as parcelas já lançadas em fatura. As que faltam são **previstas** (não gravadas): da última parcela conhecida de cada série (cartão + descrição + nº de parcelas + mês de início) até a última, uma por fatura, mesmo valor, só em faturas que ainda não fecharam. Aparecem em Faturas (mês a mês), na tela Mês, na visão do ano, no Patrimônio e em **Lançamentos** do mês (marcadas "prevista", sem abrir/editar; fora da busca em todos os meses). Categoria escolhida numa prevista (linha ou lote, id `prevista:<compra>:<n>`) vale para a compra inteira.
  - **Parcela nova herda a categoria**: na sincronização, parcela que chega sem categoria recebe a da parcela de maior número já classificada da mesma compra (`categoriasHerdadas` em `src/lib/lancamentos.ts`); categoria já escolhida não muda. Regra em `src/lib/parcelas-previstas.ts` (com testes).
  - Compra em outra moeda: vale o valor na moeda da conta (`amountInAccountCurrency`). Débito de fatura reconhecido pelo valor aceita até 0,1% (máx. R$ 1,00) de diferença.
  - Parcelamentos do próprio banco (ex.: parcelamento de fatura) não vêm pelo Open Finance: lançar à mão.
  - Extrato do cartão: a linha "TOTAL DA FATURA ANTERIOR" (Caixa) é saldo de transporte e **não** é importada. Compra sem fatura do banco usa o `billForecastDate`, cuja convenção muda por banco (Santander = mês do vencimento; Caixa = mês do fechamento): o ajuste é descoberto pelas compras que já têm fatura (`ajusteDaPrevisao`).
  - Caixa também manda: um **débito de cashback** falso junto do crédito de cashback (débito com "cashback" na descrição não é importado) e **créditos repetidos** da fatura anterior com outro id (crédito igual em data, valor, descrição e final do cartão a um da fatura anterior é descartado, um a um: `creditosRepetidos`). Com isso as faturas de jul–dez/2026 batem com o banco por centavos.
  - Pagamento de fatura de **outro banco** (ex.: boleto "CARTOES CAIXA VISA PF" pago no Santander): débito de operação `CARTAO` ou `BOLETO` vira `pagamento_fatura` quando o valor bate com uma fatura informada pelo banco (de qualquer conexão).
  - Crédito no cartão = estorno; o "pagamento recebido" no extrato do cartão **não** é importado (o pagamento é registrado na conta).
  - **Transferência entre contas do próprio dono** (ex.: Pix do Santander para o Itaú): vira `transferencia` (fora de receitas/despesas) quando o Pluggy marca a categoria "Same person transfer" ou quem paga e quem recebe têm o mesmo CPF/CNPJ (`ehTransferenciaPropria`). A XP não manda nenhum dos dois: lá ela continua normal.
  - Pagamento de fatura na conta: vira `pagamento_fatura` quando dá para saber o cartão e a fatura; senão `transferencia` (as duas ficam fora de receitas/despesas).
  - Sincronizar = reler tudo e reconciliar pelo `pluggy_transaction_id`; apaga só importados que o banco não lista mais; compra movida à mão mantém a fatura. Saldo inicial da conta é ajustado para o saldo do app bater com o do banco.
  - **Credenciais = acesso pessoal do Meu Pluggy** (Acesso à API; grátis para os próprios dados, não vence). Não lista os itens pela API: banco novo é marcado lá e o itemId (em Conexões na API) é colado em Conexões. Contas e transações têm os mesmos ids do acesso antigo pelo dashboard (conferido em 19/12/2026).
  - Conectar banco: botão com o Pluggy Connect (`pluggy-connect-sdk`), abrindo no conector MeuPluggy; o servidor cria o connect token (30 min) e o navegador só recebe esse token. Colar o itemId à mão continua como alternativa.
  - Credenciais `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` só no `.env.local`, sem `NEXT_PUBLIC_`; o cliente da API importa `server-only`. Transações só pelo `GET /v2/transactions` (o antigo foi desligado).
- **Categoria em lote** (Lançamentos): marcar linhas (ou todas as da lista, respeitando o filtro) e aplicar uma categoria pela barra (`definirCategoriaEmLote`); vale para todas as parcelas da compra. O seletor de cada linha grava na hora, sem botão de salvar.
- **Busca e tipo** (Lançamentos): busca por grafia semelhante (sem acento/maiúsculas, cada palavra em qualquer parte da descrição: `combinaBusca`), no mês ou em todos os meses; filtro Todas/Receitas/Despesas/Parcelas (`combinaTipo`: estorno conta como despesa; transferência e pagamento de fatura só em Todas; Parcelas = com `compra_id`, reais e previstas). Regras em `src/lib/lancamentos.ts` (com testes). Os filtros ficam no endereço e se combinam com a categoria.
- **Categorias**: dois níveis, grupo → subcategoria (o banco barra um terceiro nível e subcategoria de tipo diferente do grupo). Tipo `despesa` ou `receita`. Apagar categoria deixa os lançamentos sem categoria; apagar grupo apaga as subcategorias. A sincronização do banco não mexe na categoria escolhida. Categoria escolhida numa compra parcelada vale para todas as parcelas.
- **Orçamento** (`orcamentos`): valor previsto, sempre positivo, por categoria e mês (dia 1); o tipo da categoria diz se é receita ou despesa prevista. A visão do ano vai de janeiro a dezembro. O previsto por categoria é o gasto **novo** (à vista); parcelas (`compra_id`) não entram nas categorias: ficam no bloco "Parcelas no cartão", por mês de fatura, agrupadas por grupo → subcategoria da compra ("Sem categoria" por último), **incluindo as parcelas previstas** (as mesmas da tela Mês e do Patrimônio: `carregarPrevistas` em `src/lib/parcelas-previstas-dados.ts`). Mês passado = realizado; mês atual e futuros = maior entre previsto e realizado. Regras em `src/lib/orcamento.ts` (com testes).
- **Tela Mês (início)**: mostra o **mês seguinte**; a partir do **dia 25** (`DIA_DA_VIRADA`, fechamento do cartão principal), o mês depois dele. Destaque **"Ainda posso gastar:"** = receitas previstas (ou recebidas, se maior) − aporte (meta em `metas`) − fixos (maior entre previsto e consumido) − variáveis consumidos − parcelas − gastos sem categoria, tudo pelo `mes_caixa` do mês. É igual à soma das sobras das variáveis (limite − consumido) + "Livre (sem orçamento)". Categoria tem `fixa` (fixo/variável, definido em Configurar mês): é **só uma classificação** — na tela cada subcategoria fica no seu grupo (ex.: Aluguel em Moradia) com a marca "fixo", e o previsto do fixo fica reservado (não vira sobra); a coluna `pagamento` não é mais usada. Parcelas (`compra_id`) ficam só no bloco Parcelas, agrupadas pela categoria da compra (só para ver: maior valor primeiro, "Sem categoria" por último; não somam na categoria nem no orçamento dela). "Está coberto?" e "A pagar" ficam no Fluxo de caixa. Regras em `src/lib/mes.ts` (com testes).
- **Patrimônio** (aba Patrimônio): líquido = tenho − devo. Tenho = contas com saldo positivo + investimentos (Pluggy `GET /investments`, gravados em `investimentos` a cada sincronização; resgatados/zerados não contam) + bens cadastrados à mão (`bens`, tipo `bem`). Devo = falta pagar de todas as faturas (aberta, fechadas, futuras já lançadas; grupo titular + adicionais uma vez) + parcelas futuras previstas + dívidas à mão (`bens`, tipo `divida`) + contas no negativo. Foto mensal em `patrimonio_historico` (uma por mês, a última sincronização do mês vale) para o gráfico; o histórico começa em dez/2026. Regras em `src/lib/patrimonio.ts` (com testes); leitura em `src/lib/patrimonio-dados.ts`.
- **Situação da fatura**: aberta (até o fechamento), fechada, paga em parte, paga ou atrasada (`situacaoFatura` em `src/lib/fatura.ts`). "Hoje" é sempre no horário de Brasília (`src/lib/datas.ts`).

## Banco de dados e segurança
- Toda tabela tem coluna `user_id` e **segurança por linha** (Row Level Security) ativa, com políticas que restringem leitura e escrita ao próprio usuário.
- Credenciais (chaves, tokens, senhas, client IDs/secrets) **nunca** ficam no código nem no GitHub. Use `.env.local` (ignorado pelo Git) e mantenha só o `.env.example` sem valores reais.

## Stack e estrutura
- Next.js 16 (App Router, TypeScript, Tailwind) + Supabase (Postgres, Auth, RLS).
- No Next 16 o antigo `middleware.ts` se chama `src/proxy.ts`; leia `node_modules/next/dist/docs/` antes de usar APIs do Next.
- `src/lib/supabase/` — clientes do Supabase (navegador, servidor e proxy).
- `supabase/migrations/` — esquema do banco em SQL (tabelas + RLS), aplicado em ordem pelo nome do arquivo. Nunca edite uma migração já aplicada; crie uma nova.
- `supabase/tests/` — testes do banco com PGlite (Postgres em memória que imita o mínimo do Supabase: `auth.uid()`, papéis `anon`/`authenticated`). Toda regra nova do banco ganha teste aqui, inclusive de segurança por linha.
- `src/app/(app)/` — telas com login; cada Server Action chama `exigirUsuario()` antes de gravar.
- Comandos: `npm run dev` (rodar), `npm test` (testes), `npm run lint`, `npm run build`.

## Forma de trabalhar
- Antes de cada passo, explique em português o que vai fazer e para quê.
