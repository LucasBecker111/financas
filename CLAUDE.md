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
- **Parcelas**: uma parcela por fatura. A parcela 1 vai para a fatura da data da compra e cada parcela seguinte para a fatura do mês seguinte. Centavos que sobram da divisão ficam na primeira parcela. Cada parcela é uma linha, ligadas por `compra_id`; editar/excluir pode valer para "só esta", "esta e as próximas" ou "todas".
- **Estorno**: é um lançamento **positivo** no cartão, na fatura em que o estorno aparece.
- **Pagamento de fatura**: lançamento na conta (`tipo = 'pagamento_fatura'`, negativo, ligado ao cartão e ao vencimento pagos). Diminui o saldo da conta, mas **não entra em receitas/despesas** (as compras já contaram no mês do vencimento). Mesmo para `transferencia`. Regra em `src/lib/lancamentos.ts` (`contaNoResultado`).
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
