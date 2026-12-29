"use client";

// Lista de simulações (liga/desliga, editar) e a janela para criar, alterar ou excluir uma.
import { useEffect, useRef, useState, useTransition } from "react";
import { PlusIcon } from "lucide-react";
import type { Grupo } from "@/lib/categorias";
import { nomeDoMes, somarMeses } from "@/lib/datas";
import { formatarReais, lerValor } from "@/lib/dinheiro";
import { diferencaPorMes, type EntradaSimulacao, type FormaSimulacao, type Simulacao, type TipoSimulacao } from "@/lib/planejamento";
import { botao, botaoPerigo, botaoSecundario, Campo, campo } from "@/components/campos";
import { cn } from "@/lib/utils";
import { excluirSimulacao, ligarSimulacao, salvarSimulacao } from "./acoes";

type Valores = Record<string, { mes: string; centavos: number }[]>;
type Item = Simulacao & { impacto: number; depois: number };

const curto = (mes: string) => `${nomeDoMes(mes).slice(0, 3)}/${mes.slice(2, 4)}`;
const semCentavos = (c: number) => formatarReais(c).replace(/,00$/, "");
const FALHOU = "Não foi possível salvar. Verifique a conexão e tente de novo.";

/** "4x de R$ 3.000 a partir de ago/27" */
function descrever(s: Simulacao, categoria: string | undefined): string {
  const inicio = curto(s.mes_inicio);
  const periodo = s.mes_fim && s.mes_fim !== s.mes_inicio ? `${inicio} a ${curto(s.mes_fim)}` : inicio;
  const valor = Number(s.valor_centavos ?? 0);
  if (s.tipo === "ajuste" || s.tipo === "valor" || s.tipo === "corte") {
    if (!categoria) return "A categoria foi apagada: sem efeito. Edite e escolha outra.";
    if (s.tipo === "valor") return `${categoria} passa a ${semCentavos(valor)} por mês, ${periodo}`;
    if (s.tipo === "corte") return `Cortar ${categoria}, ${periodo}`;
    const quanto = s.percentual != null ? `${Math.abs(s.percentual)}%` : `${semCentavos(Math.abs(valor))} por mês`;
    return `${(s.percentual ?? valor) > 0 ? "Aumentar" : "Reduzir"} ${categoria} em ${quanto}, ${periodo}`;
  }
  const como =
    s.forma === "mensal"
      ? `${semCentavos(valor)} por mês, ${periodo}`
      : s.forma === "parcelada"
        ? `${semCentavos(valor)} em ${s.parcelas}x a partir de ${inicio}`
        : `${semCentavos(valor)} em ${inicio}`;
  return `${s.tipo === "receita" ? "Receita: " : ""}${como}${categoria ? ` · ${categoria}` : ""}`;
}

export function Simulacoes({
  itens,
  grupos,
  porMes,
  valores,
  de,
  ate,
  bloqueada,
}: {
  itens: Item[];
  grupos: Grupo[];
  /** Valor por mês no orçamento atual, em texto, por categoria. */
  porMes: Record<string, string>;
  /** Os mesmos valores, mês a mês. */
  valores: Valores;
  de: string;
  ate: string;
  /** Falta a tabela no banco: não dá para criar. */
  bloqueada: boolean;
}) {
  const [aberta, setAberta] = useState<{ item: Item | null; vez: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const janela = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (aberta) janela.current?.showModal();
  }, [aberta]);
  // `vez` faz cada abertura começar com o formulário limpo.
  const abrir = (item: Item | null) => setAberta((a) => ({ item, vez: (a?.vez ?? 0) + 1 }));
  const nomes = new Map(grupos.flatMap((g) => [[g.id, g.nome] as const, ...g.subcategorias.map((s) => [s.id, s.nome] as const)]));

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <p className="text-sm font-semibold">Simulações</p>
        <button type="button" disabled={bloqueada} onClick={() => abrir(null)} className={cn(botao, "h-8 px-3")}>
          <PlusIcon className="size-4" /> Nova
        </button>
      </div>
      {erro && (
        <p role="alert" className="border-b border-border px-5 py-2 text-sm text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
      {itens.length ? (
        <ul className="divide-y divide-border">
          {itens.map((s) => (
            <Linha
              key={s.id}
              item={s}
              texto={descrever(s, s.categoria_id ? nomes.get(s.categoria_id) : undefined)}
              editar={() => abrir(s)}
              avisar={setErro}
            />
          ))}
        </ul>
      ) : (
        <p className="px-5 py-6 text-sm text-muted-foreground">
          {bloqueada
            ? "O botão Nova será liberado depois que você rodar a migração indicada no aviso acima."
            : "Nenhuma ainda. Crie um projeto, uma receita extra ou uma mudança de custo e veja como o ano termina. O orçamento não muda."}
        </p>
      )}
      <dialog
        ref={janela}
        aria-label="Simulação"
        // O aviso de fechamento pode chegar depois de a janela já ter sido aberta de novo.
        onClose={() => !janela.current?.open && setAberta(null)}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/40"
      >
        {aberta && <Formulario key={aberta.vez} item={aberta.item} grupos={grupos} porMes={porMes} valores={valores} de={de} ate={ate} fechar={() => janela.current?.close()} />}
      </dialog>
    </section>
  );
}

function Linha({ item: s, texto, editar, avisar }: { item: Item; texto: string; editar: () => void; avisar: (e: string | null) => void }) {
  const [salvando, iniciar] = useTransition();
  const [escolha, setEscolha] = useState<boolean | null>(null);
  const ativa = salvando && escolha !== null ? escolha : s.ativa;

  function alternar() {
    const nova = !ativa;
    setEscolha(nova);
    avisar(null);
    iniciar(async () => {
      try {
        const r = await ligarSimulacao(s.id, nova);
        if (r.erro) avisar(r.erro);
      } catch {
        avisar(FALHOU);
      }
    });
  }

  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <button
        type="button"
        role="switch"
        aria-checked={ativa}
        aria-label={`Incluir ${s.nome} na conta`}
        disabled={salvando}
        onClick={alternar}
        className={cn("relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors", ativa ? "bg-primary" : "bg-muted-foreground/30")}
      >
        <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform", ativa && "translate-x-4")} />
      </button>
      <button type="button" onClick={editar} title="Editar" className={cn("group min-w-0 flex-1 cursor-pointer text-start", !ativa && "opacity-60")}>
        <span className="block truncate text-sm font-medium group-hover:text-primary">{s.nome}</span>
        <span className="block text-xs text-muted-foreground">{texto}</span>
      </button>
      <span className={cn("shrink-0 text-end tabular-nums", !ativa && "opacity-60")}>
        <span
          className={cn(
            "block text-sm font-semibold",
            s.impacto > 0 ? "text-emerald-600 dark:text-emerald-400" : s.impacto < 0 ? "text-rose-500" : "text-muted-foreground",
          )}
        >
          {s.impacto === 0 ? "sem efeito" : `${s.impacto > 0 ? "+" : "−"}${formatarReais(Math.abs(s.impacto))}`}
        </span>
        <span className="block text-[11px] text-muted-foreground">
          {s.depois ? `+ ${semCentavos(s.depois)} depois do ano` : s.impacto ? "na economia" : "no período"}
        </span>
      </span>
    </li>
  );
}

const TIPOS: { id: TipoSimulacao; texto: string }[] = [
  { id: "gasto", texto: "Projeto" },
  { id: "ajuste", texto: "Ajustar" },
  { id: "corte", texto: "Cortar" },
  { id: "receita", texto: "Receita" },
];

function Botoes<T extends string>({ opcoes, atual, mudar, rotulo }: { opcoes: { id: T; texto: string }[]; atual: T; mudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="group" aria-label={rotulo} className="flex rounded-lg border border-border bg-muted p-0.5">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={atual === o.id}
          onClick={() => mudar(o.id)}
          className={cn(
            "h-8 flex-1 rounded-md px-1 text-[13px] font-medium transition-colors",
            atual === o.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

function Formulario({
  item,
  grupos,
  porMes,
  valores,
  de,
  ate,
  fechar,
}: {
  item: Item | null;
  grupos: Grupo[];
  porMes: Record<string, string>;
  valores: Valores;
  de: string;
  ate: string;
  fechar: () => void;
}) {
  // Na tela, "novo valor" é uma das formas de Ajustar.
  const [tipo, setTipo] = useState<TipoSimulacao>(item?.tipo === "valor" ? "ajuste" : (item?.tipo ?? "gasto"));
  const [forma, setForma] = useState<FormaSimulacao>(item?.forma ?? "unica");
  const [categoriaId, setCategoriaId] = useState(item?.categoria_id ?? "");
  const [direcao, setDirecao] = useState<"valor" | "reduzir" | "aumentar">(
    item?.tipo !== "ajuste" ? "valor" : Number(item.percentual ?? item.valor_centavos) > 0 ? "aumentar" : "reduzir",
  );
  const [unidade, setUnidade] = useState<"reais" | "percentual">(item?.percentual != null ? "percentual" : "reais");
  const [valor, setValor] = useState(
    item?.percentual != null
      ? String(Math.abs(item.percentual))
      : item?.valor_centavos != null
        ? (Math.abs(Number(item.valor_centavos)) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })
        : "",
  );
  const [inicio, setInicio] = useState(item?.mes_inicio.slice(0, 7) ?? de);
  const [fim, setFim] = useState(item?.mes_fim?.slice(0, 7) ?? ate);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  const mudaCusto = tipo === "ajuste" || tipo === "corte";
  const comFim = mudaCusto || forma === "mensal";
  // Do início do período até dezembro, mais os meses que a simulação já usa.
  const meses: string[] = [];
  const inicial = item?.mes_inicio.slice(0, 7);
  const final = item?.mes_fim?.slice(0, 7);
  const primeiro = inicial && inicial < de ? inicial : de;
  const ultimo = [ate, inicial ?? "", final ?? ""].reduce((a, b) => (a > b ? a : b));
  for (let m = primeiro; m <= ultimo; m = somarMeses(m, 1)) meses.push(m);
  const opcoesMes = meses.map((m) => (
    <option key={m} value={m}>
      {curto(m)}
    </option>
  ));

  const executar = (acao: () => Promise<{ erro?: string }>) => {
    setErro(null);
    iniciar(async () => {
      try {
        const r = await acao();
        if (r.erro) setErro(r.erro);
        else fechar();
      } catch {
        setErro(FALHOU);
      }
    });
  };
  const salvar = (f: FormData) => {
    const t = (n: string) => String(f.get(n) ?? "");
    const entrada: EntradaSimulacao = {
      tipo, forma, categoriaId, direcao, unidade, valor, inicio, fim,
      nome: t("nome"), parcelas: t("parcelas"),
    };
    executar(() => salvarSimulacao(item?.id ?? null, entrada));
  };

  // Projeto usa categoria de despesa; receita, de receita; mudar e cortar, qualquer uma (grupo inteiro inclusive).
  const visiveis = grupos.filter((g) => mudaCusto || g.tipo === (tipo === "receita" ? "receita" : "despesa"));
  // Mudança sem nome próprio guarda o da categoria: o campo volta vazio, para acompanhar a categoria escolhida.
  const daCategoria = grupos.flatMap((g) => [g, ...g.subcategorias]).find((c) => c.id === item?.categoria_id)?.nome;
  const nomeInicial = (item?.tipo === "ajuste" || item?.tipo === "valor" || item?.tipo === "corte") && item.nome === daCategoria ? "" : item?.nome;
  const novoValor = tipo === "ajuste" && direcao === "valor";
  const emPercentual = tipo === "ajuste" && !novoValor && unidade === "percentual";
  const centavos = novoValor ? lerValor(valor.trim()) : null;
  const diferenca = centavos && categoriaId ? diferencaPorMes(centavos, valores[categoriaId] ?? [], inicio, fim) : "";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        salvar(new FormData(e.currentTarget));
      }}
      className="space-y-4"
    >
      <p className="font-semibold">{item ? "Editar simulação" : "Nova simulação"}</p>
      <Botoes
        rotulo="O que simular"
        opcoes={TIPOS}
        atual={tipo}
        mudar={(t) => {
          setTipo(t);
          setCategoriaId("");
          setErro(null);
        }}
      />
      <Campo rotulo={mudaCusto ? "Nome (opcional)" : "Nome"}>
        <input
          name="nome"
          required={!mudaCusto}
          maxLength={80}
          autoComplete="off"
          defaultValue={nomeInicial}
          placeholder={mudaCusto ? "Usa o nome da categoria" : tipo === "receita" ? "Bônus" : "Viagem ao Chile"}
          className={campo}
        />
      </Campo>
      <Campo rotulo={mudaCusto ? "Categoria" : "Categoria (opcional)"}>
        <select required={mudaCusto} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} className={campo}>
          <option value="" disabled={mudaCusto}>
            {mudaCusto ? "Escolher…" : "Sem categoria"}
          </option>
          {visiveis.map((g) =>
            g.subcategorias.length ? (
              <optgroup key={g.id} label={g.nome}>
                <option value={g.id}>{mudaCusto ? `${g.nome} (tudo)` : g.nome}</option>
                {g.subcategorias.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ),
          )}
        </select>
        {mudaCusto && categoriaId && (
          <span className="mt-1.5 block text-xs text-muted-foreground tabular-nums">
            Hoje: {porMes[categoriaId] || "sem valor no orçamento deste período"}
          </span>
        )}
      </Campo>

      {tipo === "ajuste" && (
        <div className="space-y-3">
          <Botoes
            rotulo="Como ajustar"
            opcoes={[{ id: "valor", texto: "Novo valor" }, { id: "reduzir", texto: "Reduzir" }, { id: "aumentar", texto: "Aumentar" }]}
            atual={direcao}
            mudar={(d) => {
              // Um valor cheio não serve de diferença, nem o contrário.
              if ((d === "valor") !== (direcao === "valor")) setValor("");
              setDirecao(d);
            }}
          />
          {!novoValor && (
            <Botoes rotulo="Unidade" opcoes={[{ id: "reais", texto: "Em R$" }, { id: "percentual", texto: "Em %" }]} atual={unidade} mudar={setUnidade} />
          )}
        </div>
      )}
      {!mudaCusto && (
        <Botoes
          rotulo="Como o valor se repete"
          opcoes={[{ id: "unica", texto: "À vista" }, { id: "parcelada", texto: "Parcelado" }, { id: "mensal", texto: "Todo mês" }]}
          atual={forma}
          mudar={setForma}
        />
      )}

      <div className="grid grid-cols-2 gap-3">
        {tipo !== "corte" && (
          <div className={mudaCusto ? "col-span-2" : undefined}>
          <Campo
            rotulo={
              novoValor ? "Novo valor por mês (R$)" : tipo === "ajuste" ? (emPercentual ? "Quanto (%)" : "Quanto por mês (R$)") : forma === "mensal" ? "Valor por mês (R$)" : "Valor total (R$)"
            }
          >
            <input name="valor" required inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={emPercentual ? "10" : "0,00"} className={campo} />
          </Campo>
          </div>
        )}
        {!mudaCusto && forma === "parcelada" && (
          <Campo rotulo="Parcelas">
            <input name="parcelas" type="number" required min={2} max={48} defaultValue={item?.parcelas ?? 2} className={campo} />
          </Campo>
        )}
        <Campo rotulo={comFim ? "De" : forma === "parcelada" ? "Primeira parcela em" : "Mês"}>
          <select name="inicio" value={inicio} onChange={(e) => setInicio(e.target.value)} className={campo}>
            {opcoesMes}
          </select>
        </Campo>
        {comFim && (
          <Campo rotulo="Até">
            <select name="fim" value={fim} onChange={(e) => setFim(e.target.value)} className={campo}>
              {opcoesMes}
            </select>
          </Campo>
        )}
      </div>
      {diferenca && (
        <p aria-live="polite" className="text-sm font-medium tabular-nums">
          {diferenca}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {!mudaCusto
          ? "Conta no mês em que o dinheiro sai ou entra. No cartão, use o mês da fatura."
          : "Muda o que está orçado e ainda não aconteceu. Parcelas já feitas e o que já foi gasto continuam."}
      </p>
      {erro && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        {item && (
          <button
            type="button"
            disabled={salvando}
            onClick={() => (confirmar ? executar(() => excluirSimulacao(item.id)) : setConfirmar(true))}
            className={cn(botaoPerigo, "me-auto h-9")}
          >
            {confirmar ? "Confirmar exclusão" : "Excluir"}
          </button>
        )}
        <button type="button" onClick={fechar} className={botaoSecundario}>
          Cancelar
        </button>
        <button disabled={salvando} className={botao}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}
