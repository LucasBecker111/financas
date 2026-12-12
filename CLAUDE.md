# Finanças — regras do projeto

## Escopo
- App de finanças pessoais de uso exclusivo do dono, com as contas dele. Não é multi-cliente nem produto.

## Regras contábeis
- **Regime de caixa**: o lançamento conta no mês em que o dinheiro sai ou entra de fato.
- **Cartão de crédito**: a compra entra no mês de **vencimento da fatura**. Esse mês é calculado a partir da data da compra e dos dias de fechamento e de vencimento do cartão:
  - compra **antes** do dia de fechamento → fatura que fecha neste mês;
  - compra **no dia ou depois** do fechamento → fatura seguinte;
  - o mês do lançamento é o mês do **vencimento** dessa fatura (se o dia de vencimento for menor ou igual ao de fechamento, o vencimento cai no mês seguinte ao fechamento).
  - Confirme a regra exata do "dia do fechamento" (se entra na fatura atual ou na próxima) com o dono antes de implementar.
- **Parcelas**: uma parcela por fatura. A parcela 1 vai para a fatura da data da compra e cada parcela seguinte para a fatura do mês seguinte.
- **Estorno**: é um lançamento **positivo** no cartão, na fatura em que o estorno aparece.

## Banco de dados e segurança
- Toda tabela tem coluna `user_id` e **segurança por linha** (Row Level Security) ativa, com políticas que restringem leitura e escrita ao próprio usuário.
- Credenciais (chaves, tokens, senhas, client IDs/secrets) **nunca** ficam no código nem no GitHub. Use variáveis de ambiente / `.env` (ignorado pelo Git) e mantenha só um `.env.example` sem valores reais.

## Forma de trabalhar
- Antes de cada passo, explique em português o que vai fazer e para quê.
