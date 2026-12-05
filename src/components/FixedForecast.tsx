"use client";
// Inicio, barra 2: total de gastos fijos del mes que sigue + los 2 principales + aviso sutil.
// "Ver todo" abre el desglose (cada fila lleva al detalle de ese gasto).
import Link from "next/link";
import { useRef } from "react";
import { Icon, IconTile } from "./ui";
import Amt from "./Amt";

export type ForecastData = {
  monthLabel: string; total: string; level: "ok" | "warn" | "over";
  rows: { key: string; label: string; amount: string; short: string; pct: number; href: string; icon: string }[];
  income: string | null; remaining: string | null; remainingNeg: boolean;
};
const COLORS = ["bg-[#1E88E5]", "bg-[#F97316]", "bg-[#2E8B62]", "bg-[#8B5CF6]", "bg-[#E11D48]", "bg-[#0EA5E9]", "bg-[#CA8A04]", "bg-[#64748B]"];
const LEVEL = {
  ok: { icon: "check", cls: "text-pos", text: "Dentro de lo esperado" },
  warn: { icon: "bolt", cls: "text-warn", text: "Te estás acercando a tu límite" },
  over: { icon: "bolt", cls: "text-neg", text: "Te estás pasando de gastos el mes que viene" },
} as const;

export default function FixedForecast({ d }: { d: ForecastData }) {
  const ref = useRef<HTMLDialogElement>(null);
  const lv = LEVEL[d.level];
  const close = () => { const x = ref.current; if (!x?.open || x.classList.contains("closing")) return; x.classList.add("closing"); setTimeout(() => { x.classList.remove("closing"); x.close(); }, 200); };
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} aria-haspopup="dialog" title={lv.text}
        className="flex w-full shrink-0 items-center gap-2 rounded-2xl bg-surface px-3 py-1.5 text-left text-xs shadow-soft transition active:scale-[.98]">
        <Icon name="receipt" className="h-3.5 w-3.5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate text-muted">
          <span className="font-semibold text-text">Fijos {d.monthLabel}:</span> <b className="tabular-nums text-text"><Amt>{d.total}</Amt></b>
          {d.rows.slice(0, 2).map((r) => <span key={r.key}> · {r.label} <Amt>{r.short}</Amt></span>)}
        </span>
        <span className={`flex shrink-0 items-center ${lv.cls}`} role="img" aria-label={lv.text}><Icon name={lv.icon} className="h-3.5 w-3.5" strokeWidth={2.6} /></span>
        <span className="shrink-0 font-semibold text-primary">Ver todo ›</span>
      </button>

      <dialog ref={ref} aria-label={`Gastos fijos ${d.monthLabel}`} className="sheet bg-transparent text-text backdrop:bg-black/50"
        onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="flex max-h-[80dvh] flex-col rounded-t-[28px] bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-fab">
          <span aria-hidden="true" className="mx-auto block h-1.5 w-10 shrink-0 rounded-full bg-line" />
          <div className="mt-3 flex shrink-0 items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Gastos fijos {d.monthLabel}</h2>
              <p className={`text-xs font-semibold ${lv.cls}`}>{lv.text}</p>
            </div>
            <button type="button" onClick={close} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-bg"><Icon name="x" className="h-5 w-5" /></button>
          </div>
          {d.rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No hay cuotas, suscripciones ni gastos fijos para el mes que viene.</p>
          ) : (
            <ul className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain">
              {d.rows.map((r, i) => (
                <li key={r.key}>
                  <Link href={r.href} className="flex items-center gap-3 rounded-2xl px-1 py-2 hover:bg-bg">
                    <IconTile icon={r.icon} tone="gray" size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2 text-sm"><b className="truncate">{r.label}</b><span className="shrink-0 tabular-nums"><Amt>{r.amount}</Amt> <span className="text-xs text-muted">· {r.pct}%</span></span></span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line"><span className={`block h-full rounded-full ${COLORS[i % COLORS.length]}`} style={{ width: `${Math.max(2, r.pct)}%` }} /></span>
                    </span>
                    <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-3 shrink-0 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="font-semibold">Total fijos {d.monthLabel}</dt><dd className="font-bold tabular-nums"><Amt>{d.total}</Amt></dd></div>
            {d.income && <div className="flex justify-between text-muted"><dt>Ingresos esperados (promedio 3 meses)</dt><dd className="tabular-nums"><Amt>{d.income}</Amt></dd></div>}
            {d.remaining && <div className={`flex justify-between font-semibold ${d.remainingNeg ? "text-neg" : "text-pos"}`}><dt>{d.remainingNeg ? "Te faltan" : "Te quedan"}</dt><dd className="tabular-nums"><Amt>{d.remaining}</Amt></dd></div>}
          </dl>
        </div>
      </dialog>
    </>
  );
}
