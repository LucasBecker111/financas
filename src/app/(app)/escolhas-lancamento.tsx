// Conta/cartão e categoria da janela "Novo lançamento", lidos no servidor.
import { exigirUsuario } from "@/lib/supabase/acesso";
import { arvore, COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { OpcoesCategoria } from "@/components/categorias";
import { Campo, campo } from "@/components/campos";

export async function EscolhasLancamento() {
  const { supabase } = await exigirUsuario();
  const [contasR, cartoesR, categoriasR] = await Promise.all([
    supabase.from("contas").select("id, nome").order("nome"),
    supabase.from("cartoes").select("id, nome").order("nome"),
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
  ]);
  const grupos = [
    { rotulo: "Contas", tipo: "conta", itens: contasR.data ?? [] },
    { rotulo: "Cartões", tipo: "cartao", itens: cartoesR.data ?? [] },
  ].filter((g) => g.itens.length);

  if (contasR.error || cartoesR.error || categoriasR.error) {
    return <p className="text-sm text-rose-600 dark:text-rose-400">Não consegui ler as contas e categorias. Recarregue a página.</p>;
  }
  if (!grupos.length) {
    return <p className="text-sm text-muted-foreground">Cadastre antes uma conta ou cartão em Contas e cartões.</p>;
  }
  return (
    <>
      <Campo rotulo="Conta ou cartão">
        <select name="onde" required className={campo}>
          {grupos.map((g) => (
            <optgroup key={g.tipo} label={g.rotulo}>
              {g.itens.map((c) => (
                <option key={c.id} value={`${g.tipo}:${c.id}`}>
                  {c.nome}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Campo>
      <Campo rotulo="Categoria">
        <select name="categoria_id" defaultValue="" className={campo}>
          <OpcoesCategoria grupos={arvore((categoriasR.data ?? []) as Categoria[])} />
        </select>
      </Campo>
    </>
  );
}
