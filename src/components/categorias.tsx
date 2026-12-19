// Opções de categoria para <select>: grupos com subcategorias viram <optgroup>;
// grupo sem subcategoria é escolhível direto. Despesas primeiro, depois receitas.
import type { Grupo } from "@/lib/categorias";

export function OpcoesCategoria({ grupos }: { grupos: Grupo[] }) {
  const despesas = grupos.filter((g) => g.tipo === "despesa");
  const receitas = grupos.filter((g) => g.tipo === "receita");
  return (
    <>
      <option value="">— sem categoria</option>
      {despesas.map((g) => (
        <Grupo key={g.id} g={g} />
      ))}
      {receitas.length > 0 && <option disabled>── Receitas ──</option>}
      {receitas.map((g) => (
        <Grupo key={g.id} g={g} />
      ))}
    </>
  );
}

function Grupo({ g }: { g: Grupo }) {
  if (!g.subcategorias.length) return <option value={g.id}>{g.nome}</option>;
  return (
    <optgroup label={g.nome}>
      {g.subcategorias.map((s) => (
        <option key={s.id} value={s.id}>
          {s.nome}
        </option>
      ))}
    </optgroup>
  );
}
