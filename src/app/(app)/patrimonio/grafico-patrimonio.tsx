"use client";

// Evolução do patrimônio líquido, mês a mês (uma foto por mês, gravada na sincronização).
// Mesmo estilo do gráfico de saldo (adaptado do Securo, AGPL-3.0 — ver THIRD_PARTY_NOTICES.md).
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatarReais } from "@/lib/dinheiro";

type Ponto = { mes: string; liquido: number };

const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

function faixa(pontos: Ponto[]): [number, number] {
  const valores = pontos.map((p) => p.liquido);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const folga = Math.max((max - min) * 0.15, Math.abs(max) * 0.05, 100_000);
  return [Math.floor(min - folga), Math.ceil(max + folga)];
}

export function GraficoPatrimonio({ pontos }: { pontos: Ponto[] }) {
  if (pontos.length < 2) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        {pontos.length === 1
          ? `Primeira foto guardada em ${mesCurto(pontos[0].mes)}. O gráfico aparece a partir do próximo mês.`
          : "Sincronize os bancos em Conexões para guardar a primeira foto do patrimônio."}
      </p>
    );
  }
  return (
    <div className="h-56 w-full" role="img" aria-label="Evolução do patrimônio líquido mês a mês">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="degradePatrimonio" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--serie-1)" stopOpacity={0.18} />
              <stop offset="95%" stopColor="var(--serie-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="mes"
            tickFormatter={mesCurto}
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
                  <div className="text-muted-foreground">{mesCurto(p.mes)}</div>
                  <div className="font-medium tabular-nums">{formatarReais(p.liquido)}</div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="liquido"
            stroke="var(--serie-1)"
            strokeWidth={2}
            fill="url(#degradePatrimonio)"
            dot={{ r: 3, stroke: "var(--card)", strokeWidth: 2, fill: "var(--serie-1)" }}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
