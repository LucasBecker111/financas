"use client";

// Evolução do saldo somado das contas no mês: uma área, sem legenda, com linha-guia e dica ao passar o mouse.
// Estilo (degradê, eixos sem linha, fonte 10) adaptado do Securo (AGPL-3.0), pages/dashboard.tsx — ver THIRD_PARTY_NOTICES.md.
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatarReais } from "@/lib/dinheiro";

type Ponto = { data: string; saldo: number };

const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Faixa do eixo com folga: saldo parado vira uma linha no meio, sem marcas repetidas no eixo. */
function faixa(pontos: Ponto[]): [number, number] {
  const valores = pontos.map((p) => p.saldo);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const folga = Math.max((max - min) * 0.15, Math.abs(max) * 0.1, 10_000); // no mínimo R$ 100
  return [Math.floor(min - folga), Math.ceil(max + folga)];
}

export function GraficoSaldo({ pontos }: { pontos: Ponto[] }) {
  if (pontos.length < 2) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Poucos dias para desenhar a evolução.</p>;
  }
  return (
    <div className="h-56 w-full" role="img" aria-label="Evolução do saldo das contas no mês">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="degradeSaldo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--serie-1)" stopOpacity={0.18} />
              <stop offset="95%" stopColor="var(--serie-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="data"
            tickFormatter={(d: string) => d.slice(8, 10)}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
          />
          <YAxis
            domain={faixa(pontos)}
            tickCount={4}
            tickFormatter={(v: number) => compacto.format(Math.round(v / 100))}
            tickLine={false}
            axisLine={false}
            width={52}
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = active && payload?.[0] ? (payload[0].payload as Ponto) : null;
              if (!p) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm">
                  <div className="text-muted-foreground">{dataCurta(p.data)}</div>
                  <div className="font-medium tabular-nums">{formatarReais(p.saldo)}</div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="saldo"
            stroke="var(--serie-1)"
            strokeWidth={2}
            fill="url(#degradeSaldo)"
            dot={false}
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
