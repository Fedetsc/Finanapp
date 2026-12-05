"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART, type Slice } from "@/lib/chart-colors";
import Amt, { MASK } from "./Amt";
import { useAmountsHidden } from "./HideAmounts";

const tip = {
  contentStyle: { background: "rgb(var(--surface))", border: "1px solid rgb(var(--line))", borderRadius: 14, fontSize: 12, boxShadow: "0 4px 20px rgba(0,0,0,0.25)" },
  itemStyle: { color: "rgb(var(--text))" },
  labelStyle: { color: "rgb(var(--muted))" },
};
const money = (v: unknown) => "$" + Number(v).toLocaleString("es-AR", { maximumFractionDigits: 0 });
/** Formato del tooltip: respeta el ojito (el tooltip lo dibuja Recharts, no se puede ocultar con CSS). */
function useMoneyFormatter() {
  const hidden = useAmountsHidden();
  return hidden ? () => `$ ${MASK}` : money;
}

/** Donut con total al centro y leyenda propia debajo (porcentaje por categoría). */
export function CategoryDonut({ pie, empty, height = "h-56", centerLabel = "Total gastado" }: { pie: Slice[]; empty: string; height?: string; centerLabel?: string }) {
  const format = useMoneyFormatter(); // antes del return: los hooks siempre en el mismo orden
  if (!pie.length) return <p className="py-14 text-center text-sm text-muted">{empty}</p>;
  const total = pie.reduce((a, s) => a + s.value, 0);
  return (
    <div>
      <div className={`relative ${height}`}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={pie} dataKey="value" nameKey="name" innerRadius="70%" outerRadius="96%" paddingAngle={pie.length > 1 ? 2 : 0} stroke="none" startAngle={90} endAngle={-270}>
              {pie.map((s) => <Cell key={s.name} fill={s.color} />)}
            </Pie>
            <Tooltip {...tip} formatter={format} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-muted">{centerLabel}</span>
          <span className="text-xl font-extrabold tracking-tight"><Amt>{money(total)}</Amt></span>
        </div>
      </div>
      <ul className="mt-4 space-y-2">
        {pie.map((s) => (
          <li key={s.name} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="text-muted">{Math.round((s.value / total) * 100)}%</span>
            <span className="w-24 text-right font-semibold"><Amt>{money(s.value)}</Amt></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MonthlyBars({ bars }: { bars: { mes: string; Ingresos: number; Gastos: number }[] }) {
  const format = useMoneyFormatter();
  return (
    <div>
      <div className="mb-3 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART.income }} />Ingresos</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART.expense }} />Gastos</span>
      </div>
      <div className="h-56">
        <ResponsiveContainer>
          <BarChart data={bars} barGap={4}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="mes" tick={{ fontSize: 12, fill: CHART.axis }} axisLine={false} tickLine={false} />
            <YAxis hide />
            <Tooltip {...tip} formatter={format} cursor={{ fill: "rgb(var(--muted) / .08)" }} />
            <Bar dataKey="Ingresos" fill={CHART.income} radius={[6, 6, 0, 0]} maxBarSize={22} />
            <Bar dataKey="Gastos" fill={CHART.expense} radius={[6, 6, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Mini barras (Resumen 2x2): sin ejes ni leyenda, tooltip al tocar. */
export function MiniBars({ bars }: { bars: { mes: string; Ingresos: number; Gastos: number }[] }) {
  const format = useMoneyFormatter();
  return (
    <div className="h-full min-h-0">
      <ResponsiveContainer>
        <BarChart data={bars} barGap={1} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <XAxis dataKey="mes" hide />
          <YAxis hide />
          <Tooltip {...tip} formatter={format} cursor={{ fill: "rgb(var(--muted) / .08)" }} />
          <Bar dataKey="Ingresos" fill={CHART.income} radius={[3, 3, 0, 0]} maxBarSize={8} />
          <Bar dataKey="Gastos" fill={CHART.expense} radius={[3, 3, 0, 0]} maxBarSize={8} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Mini donut (Resumen 2x2): sin leyenda ni total al centro, tooltip al tocar. */
export function MiniDonut({ pie }: { pie: Slice[] }) {
  const format = useMoneyFormatter();
  if (!pie.length) return <div className="flex h-full items-center justify-center text-[11px] text-muted">Sin datos</div>;
  return (
    <div className="h-full min-h-0">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={pie} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="100%" paddingAngle={pie.length > 1 ? 2 : 0} stroke="none" startAngle={90} endAngle={-270}>
            {pie.map((s) => <Cell key={s.name} fill={s.color} />)}
          </Pie>
          <Tooltip {...tip} formatter={format} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Evolución del saldo (Resumen): área azul como "Historial de balance" de UX Pilot. mini = sin ejes. */
export function BalanceArea({ points, mini = false }: { points: { mes: string; Saldo: number }[]; mini?: boolean }) {
  const format = useMoneyFormatter();
  return (
    <div className={mini ? "h-full min-h-0" : "h-56"}>
      <ResponsiveContainer>
        <AreaChart data={points} margin={mini ? { top: 4, right: 0, bottom: 0, left: 0 } : { top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={mini ? "bal-mini" : "bal"} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.3} />
              <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          {!mini && <CartesianGrid vertical={false} stroke={CHART.grid} strokeOpacity={0.5} />}
          <XAxis dataKey="mes" hide={mini} tick={{ fontSize: 10, fill: CHART.axis }} axisLine={false} tickLine={false} />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip {...tip} formatter={format} />
          <Area type="monotone" dataKey="Saldo" stroke="rgb(var(--primary))" strokeWidth={mini ? 2 : 3} fill={`url(#${mini ? "bal-mini" : "bal"})`} dot={mini ? false : { r: 3, fill: "rgb(var(--primary))" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
