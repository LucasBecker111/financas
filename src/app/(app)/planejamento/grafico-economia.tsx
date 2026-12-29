"use client";

// Economia acumulada mês a mês: orçamento atual (tracejado) e com as simulações.
// Mesmo estilo do gráfico de saldo (adaptado do Securo, AGPL-3.0 — ver THIRD_PARTY_NOTICES.md).
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { nomeDoMes } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";

type Ponto = { mes: string; base: number; simulado: number };

const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const mesCurto = (m: string) => nomeDoMes(m).slice(0, 3);

const Traco = ({ simulado }: { simulado?: boolean }) => (
  <span
    aria-hidden="true"
    className="inline-block w-4 border-t-2"
    style={{ borderColor: simulado ? "var(--serie-1)" : "var(--muted-foreground)", borderStyle: simulado ? "solid" : "dashed" }}
  />
);

export function GraficoEconomia({ pontos, comSimulacao }: { pontos: Ponto[]; comSimulacao: boolean }) {
  return (
    <div>
      {comSimulacao && (
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Traco simulado /> Com as simulações
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Traco /> Orçamento atual
          </span>
        </div>
      )}
      <div className="h-56 w-full" role="img" aria-label="Economia acumulada mês a mês; os valores estão na tabela abaixo">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pontos} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tickLine={false} axisLine={false} minTickGap={12} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
            <YAxis
              tickCount={4}
              tickFormatter={(v: number) => compacto.format(Math.round(v / 100))}
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const p = active && payload?.[0] ? (payload[0].payload as Ponto) : null;
                if (!p) return null;
                return (
                  <div className="space-y-0.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm">
                    <div className="text-muted-foreground">Acumulado até {nomeDoMes(p.mes)}</div>
                    {comSimulacao && (
                      <div className="flex items-center gap-1.5 font-medium tabular-nums">
                        <Traco simulado /> {formatarReais(p.simulado)}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 tabular-nums">
                      {comSimulacao && <Traco />} {formatarReais(p.base)}
                    </div>
                  </div>
                );
              }}
            />
            {comSimulacao && (
              <Line type="linear" dataKey="base" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            )}
            <Line
              type="linear"
              dataKey="simulado"
              stroke="var(--serie-1)"
              strokeWidth={2}
              dot={{ r: 3, stroke: "var(--card)", strokeWidth: 2, fill: "var(--serie-1)" }}
              activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
