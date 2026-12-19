-- Categorias em dois níveis (grupo -> subcategoria) e orçamento por categoria e mês.
-- Regras (ver CLAUDE.md): toda tabela tem user_id e RLS; valores em centavos.

-- =========================================================================
-- Categorias: grupo (sem pai) e subcategoria (com pai), no máximo dois níveis.
-- =========================================================================
alter table public.categorias
  add column grupo_id uuid,
  add column cor text check (cor is null or cor ~ '^#[0-9a-fA-F]{6}$'),
  add column ordem integer not null default 0,
  add column ativa boolean not null default true,
  add constraint categoria_nao_e_pai_de_si check (grupo_id is null or grupo_id <> id),
  add constraint categorias_grupo_fkey foreign key (grupo_id, user_id)
    references public.categorias (id, user_id) on delete cascade;

-- O nome se repete só em grupos diferentes ("Outros" em Moradia e em Saúde).
alter table public.categorias drop constraint categorias_user_id_nome_tipo_key;
create unique index categorias_nome_unico on public.categorias
  (user_id, tipo, coalesce(grupo_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(nome)));
create index categorias_grupo_idx on public.categorias (grupo_id) where grupo_id is not null;

-- Pai tem de ser grupo (sem pai) e do mesmo tipo; quem tem filhos não vira subcategoria.
create function public.categorias_validar_grupo() returns trigger
language plpgsql set search_path = '' as $$
declare
  pai record;
begin
  if new.grupo_id is not null then
    select grupo_id, tipo into pai from public.categorias where id = new.grupo_id;
    if pai.grupo_id is not null then
      raise exception 'Categoria só tem dois níveis: o grupo escolhido já é uma subcategoria.';
    end if;
    if pai.tipo <> new.tipo then
      raise exception 'A subcategoria tem de ser do mesmo tipo (receita/despesa) do grupo.';
    end if;
    if exists (select 1 from public.categorias where grupo_id = new.id) then
      raise exception 'Este grupo tem subcategorias e não pode virar subcategoria.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.tipo <> old.tipo
     and exists (select 1 from public.categorias where grupo_id = new.id) then
    raise exception 'Este grupo tem subcategorias: mude o tipo delas antes (ou crie outro grupo).';
  end if;
  return new;
end;
$$;

create trigger categorias_validar_grupo
  before insert or update of grupo_id, tipo on public.categorias
  for each row execute function public.categorias_validar_grupo();

-- Apagar uma categoria só limpa a categoria dos lançamentos (não apaga nem bloqueia).
alter table public.lancamentos drop constraint lancamentos_categoria_id_user_id_fkey;
alter table public.lancamentos add constraint lancamentos_categoria_id_user_id_fkey
  foreign key (categoria_id, user_id) references public.categorias (id, user_id)
  on delete set null (categoria_id);

-- =========================================================================
-- Orçamentos: valor previsto por categoria e mês (sempre positivo; o tipo da
-- categoria diz se é receita prevista ou despesa prevista).
-- =========================================================================
create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria_id uuid not null,
  mes date not null check (extract(day from mes) = 1),
  valor_centavos bigint not null check (valor_centavos >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, categoria_id, mes),
  foreign key (categoria_id, user_id) references public.categorias (id, user_id) on delete cascade
);

create index orcamentos_user_mes_idx on public.orcamentos (user_id, mes);

alter table public.orcamentos enable row level security;

create policy "dono acessa seus orcamentos" on public.orcamentos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.orcamentos to authenticated;
grant execute on function public.categorias_validar_grupo() to authenticated;
revoke all on public.orcamentos from anon;
