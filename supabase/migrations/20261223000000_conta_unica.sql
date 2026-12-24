-- Despesa fixa que vem numa conta só por mês (luz, aluguel, condomínio): quando ela chega,
-- o previsto zera, mesmo que o valor seja menor. Desmarcado: fica prevista a diferença.
alter table public.categorias
  add column conta_unica boolean not null default false;
