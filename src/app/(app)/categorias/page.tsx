// Categorias (grupo -> subcategorias). Formato adaptado da tela de categorias do Securo
// (AGPL-3.0), frontend/src/pages/categories.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import { ChevronDownIcon, TagIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { arvore, COLUNAS_CATEGORIA, type Categoria, type Grupo, type TipoCategoria } from "@/lib/categorias";
import { BotaoExcluirCategoria, JanelaCategoria } from "@/components/janela-categoria";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, CartaoPainel, Campo, Mensagens, botao, botaoSecundario, campo } from "@/components/comum";
import { criarCategoria, criarEmLote, editarCategoria } from "./acoes";

export default function Pagina(props: PageProps<"/categorias">) {
  return (
    <>
      <Cabecalho secao="Configurar" titulo="Categorias" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const TITULO: Record<TipoCategoria, string> = { despesa: "Despesas", receita: "Receitas" };

async function Conteudo({ searchParams }: Pick<PageProps<"/categorias">, "searchParams">) {
  const { erro, ok } = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  const grupos = arvore((data ?? []) as Categoria[]);
  const doTipo = (t: TipoCategoria) => grupos.filter((g) => g.tipo === t);

  return (
    <div className="space-y-5">
      <Mensagens erro={erro} ok={ok} />
      {error && <Mensagens erro={`Não consegui ler as categorias: ${error.message}`} />}

      <JanelaCategoria grupos={grupos}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {(["despesa", "receita"] as const).map((t) => (
            <section key={t} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{TITULO[t]}</p>
                <p className="text-xs text-muted-foreground">
                  {plural(doTipo(t).length, "grupo", "grupos")} ·{" "}
                  {plural(doTipo(t).reduce((s, g) => s + g.subcategorias.length, 0), "subcategoria", "subcategorias")}
                </p>
              </div>
              {doTipo(t).length ? (
                <ul>
                  {doTipo(t).map((g) => (
                    <LinhaGrupo key={g.id} grupo={g} />
                  ))}
                </ul>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Nenhuma categoria de {t === "despesa" ? "despesa" : "receita"} ainda.
                </p>
              )}
            </section>
          ))}
        </div>

        <div className="space-y-5 lg:col-span-5">
          <CartaoPainel titulo="Cadastrar em lote">
            <form action={criarEmLote} className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Uma linha por grupo, com as subcategorias depois de dois-pontos, separadas por vírgula. O que já existe é
                mantido.
              </p>
              <Campo rotulo="Tipo">
                <select name="tipo" defaultValue="despesa" className={campo}>
                  <option value="despesa">Despesa</option>
                  <option value="receita">Receita</option>
                </select>
              </Campo>
              <Campo rotulo="Categorias">
                <textarea
                  name="lote"
                  rows={7}
                  required
                  className={`${campo} h-auto py-2 font-mono text-xs leading-relaxed`}
                  placeholder={"Moradia: Aluguel, IPTU, Condomínio\nAlimentação: Mercado, Ifood, Restaurante\nSalário: Salário, Bônus"}
                />
              </Campo>
              <div className="flex justify-end">
                <button className={botao}>Cadastrar</button>
              </div>
            </form>
          </CartaoPainel>

          <CartaoPainel titulo="Nova categoria">
            <form action={criarCategoria} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo rotulo="Nome">
                  <input name="nome" required className={campo} placeholder="Farmácia" />
                </Campo>
              </div>
              <Campo rotulo="Dentro do grupo">
                <select name="grupo_id" defaultValue="" className={campo}>
                  <option value="">— nenhum (é um grupo)</option>
                  {(["despesa", "receita"] as const).map((t) =>
                    doTipo(t).length ? (
                      <optgroup key={t} label={TITULO[t]}>
                        {doTipo(t).map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.nome}
                          </option>
                        ))}
                      </optgroup>
                    ) : null,
                  )}
                </select>
              </Campo>
              <Campo rotulo="Tipo (se for grupo)">
                <select name="tipo" defaultValue="despesa" className={campo}>
                  <option value="despesa">Despesa</option>
                  <option value="receita">Receita</option>
                </select>
              </Campo>
              <div className="flex justify-end sm:col-span-2">
                <button className={botao}>Adicionar</button>
              </div>
            </form>
          </CartaoPainel>
          <p className="px-1 text-xs text-muted-foreground">
            Excluir uma categoria não apaga lançamentos: eles ficam sem categoria ou passam para outra, como você
            escolher. Excluir um grupo exclui as subcategorias dele.
          </p>
        </div>
      </div>
      </JanelaCategoria>
    </div>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function LinhaGrupo({ grupo }: { grupo: Grupo }) {
  const cor = grupo.cor ?? "#64748b";
  return (
    <li className="border-b border-border last:border-0">
      <details className="group" open>
        <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg text-white" style={{ backgroundColor: cor }}>
            <TagIcon className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{grupo.nome}</span>
            <span className="block text-xs text-muted-foreground">
              {grupo.subcategorias.length
                ? grupo.subcategorias.map((s) => s.nome).join(" · ")
                : "sem subcategorias"}
            </span>
          </span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <ul className="border-t border-border bg-muted/30">
          {grupo.subcategorias.map((s) => (
            <li key={s.id} className="border-b border-border/60 last:border-0">
              <Editar categoria={s} cor={cor} />
            </li>
          ))}
          <li className="border-t border-border">
            <Editar categoria={grupo} cor={cor} ehGrupo />
          </li>
        </ul>
      </details>
    </li>
  );
}

function Editar({ categoria, cor, ehGrupo = false }: { categoria: Categoria; cor: string; ehGrupo?: boolean }) {
  return (
    <details className="group/e">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-2 ps-[4.25rem] pe-5 text-sm transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        {ehGrupo ? (
          <span className="flex-1 text-xs font-medium text-muted-foreground">Editar grupo “{categoria.nome}”</span>
        ) : (
          <>
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
            <span className="flex-1 truncate">{categoria.nome}</span>
          </>
        )}
        <span className="text-xs text-muted-foreground group-open/e:hidden">editar</span>
      </summary>
      <div className="flex flex-wrap items-end gap-2 py-3 ps-[4.25rem] pe-5">
        <form action={editarCategoria.bind(null, categoria.id)} className="flex flex-1 flex-wrap items-end gap-2">
          <input name="nome" defaultValue={categoria.nome} required className={`${campo} min-w-40 flex-1`} aria-label="Nome" />
          {ehGrupo && (
            <input
              name="cor"
              type="color"
              defaultValue={cor}
              className="h-9 w-11 cursor-pointer rounded-md border border-input bg-transparent p-1"
              aria-label="Cor do grupo"
            />
          )}
          <button className={botaoSecundario}>Salvar</button>
        </form>
        <BotaoExcluirCategoria id={categoria.id}>{ehGrupo ? "Excluir grupo…" : "Excluir…"}</BotaoExcluirCategoria>
      </div>
    </details>
  );
}
