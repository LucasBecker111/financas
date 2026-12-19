-- Categoria fixa (aluguel, IPTU, assinaturas: valor previsto todo mês) ou variável
-- (mercado, ifood: limite a gastar). Usado na tela Mês para calcular quanto ainda dá para gastar.
-- A coluna `pagamento` (cartão/conta) deixa de ser usada pelo app.
alter table public.categorias
  add column fixa boolean not null default false;
