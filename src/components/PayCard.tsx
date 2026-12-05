"use client";
// Inicio: UNA sola tarjeta "Qué tengo que pagar" con [Este mes | Próximo mes].
//   Este mes: "Queda $X de $Y" + barra + checklist (tildar = pagar con la cuenta elegida; baja al instante).
//   Próximo mes: total de fijos + el principal (con aumento si corresponde) + "Ver todo ›" con el desglose y %.
//   Abajo, una línea de badges: Suscripciones (abre el pago rápido) y Gastos fijos (va a la lista).
// Los meses salen de la fecha de hoy (servidor): al cambiar de mes se corren solos.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FixedPayResult } from "@/lib/fixed-actions";
import { ChecklistItem, ProgressBar, SegmentedControl } from "./ds";
import { Icon, IconTile } from "./ui";
import Amt from "./Amt";
import QuickPaySheet, { type QuickItem, type QuickResult } from "./QuickPaySheet";

export type CheckItem = { key: string; id: string; name: string; amount: string; cents: string; paid: boolean; due: string | null };
export type ForecastData = {
  monthLabel: string; total: string; level: "ok" | "warn" | "over";
  rows: { key: string; label: string; amount: string; pct: number; href: string; icon: string; raised?: boolean }[];
  income: string | null; remaining: string | null; remainingNeg: boolean;
};
type Props = {
  monthLabel: string; items: CheckItem[]; forecast: ForecastData;
  accounts: { id: string; name: string; currency: string }[]; defaultAccountId: string;
  action: (fd: FormData) => Promise<FixedPayResult>;
  subs: QuickItem[]; defaultSubAccount: string; paySub: (fd: FormData) => Promise<QuickResult>;
};

const VISIBLE = 3; // filas de la checklist que entran sin scroll; el resto, en "+N más"
const COLORS = ["bg-primary", "bg-pos", "bg-warn", "bg-neg", "bg-muted", "bg-dot"];
const LEVEL = {
  ok: { cls: "text-pos", text: "Dentro de lo esperado" },
  warn: { cls: "text-warn", text: "Te estás acercando a tu límite" },
  over: { cls: "text-neg", text: "Te estás pasando de gastos el mes que viene" },
} as const;
const fmt = (c: bigint) => "$" + (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + (c % 100n).toString().padStart(2, "0");

function Sheet({ dref, title, children }: { dref: React.RefObject<HTMLDialogElement>; title: string; children: React.ReactNode }) {
  const close = () => { const x = dref.current; if (!x?.open || x.classList.contains("closing")) return; x.classList.add("closing"); setTimeout(() => { x.classList.remove("closing"); x.close(); }, 200); };
  return (
    <dialog ref={dref} aria-label={title} className="sheet bg-transparent text-text backdrop:bg-black/60"
      onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="flex max-h-[80dvh] flex-col rounded-t-[24px] border-t border-line/30 bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-card">
        <span aria-hidden="true" className="mx-auto block h-1 w-10 shrink-0 rounded-full bg-dot" />
        <div className="mt-3 flex shrink-0 items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" onClick={close} aria-label="Cerrar" className="rounded-full p-1.5 text-muted transition hover:bg-tag/50 active:scale-95"><Icon name="x" className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export default function PayCard({ monthLabel, items, forecast: f, accounts, defaultAccountId, action, subs, defaultSubAccount, paySub }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"este" | "proximo">("este");
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [paying, setPaying] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]); // pagados ahora (antes de que vuelvan los datos del servidor)
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const allRef = useRef<HTMLDialogElement>(null);
  const nextRef = useRef<HTMLDialogElement>(null);

  const isPaid = (i: CheckItem) => i.paid || done.includes(i.key);
  const total = items.reduce((s, i) => s + BigInt(i.cents), 0n);
  const paid = items.filter(isPaid).reduce((s, i) => s + BigInt(i.cents), 0n);
  const left = total - paid;
  const pct = total > 0n ? Number((paid * 100n) / total) : 0;
  const allPaid = items.length > 0 && left <= 0n;
  const pendingCount = items.filter((i) => !isPaid(i)).length;
  // Primero lo pendiente (lo más urgente arriba), después lo pagado.
  const ordered = [...items.filter((i) => !isPaid(i)), ...items.filter(isPaid)];

  async function pay(i: CheckItem) {
    if (isPaid(i) || paying || !accountId) return;
    setError(null); setPaying(i.key);
    const fd = new FormData(); fd.set("id", i.id); fd.set("accountId", accountId);
    const r = await action(fd);
    setPaying(null);
    if (!r.ok) { setError({ key: i.key, text: r.error }); return; }
    setDone((d) => [...d, i.key]);
    router.refresh(); // saldos de la tarjeta principal
  }
  const row = (i: CheckItem) => (
    <ChecklistItem key={i.key} checked={isPaid(i)} busy={paying === i.key} disabled={!!paying || !accountId} onToggle={() => pay(i)}
      name={i.name} href={`/gastos-fijos?id=${i.id}`} detail={isPaid(i) ? "Pagado" : i.due ? `Vence ${i.due}` : "Pendiente"}
      amount={<Amt>{i.amount}</Amt>} error={error?.key === i.key ? error.text : undefined} />
  );
  const accountSelect = (
    <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-sub">Pagar con
      <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cuenta para pagar"
        className="min-w-0 flex-1 rounded-lg border border-line/50 bg-bg px-2 py-1 text-xs font-semibold normal-case tracking-normal text-text">
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
  );
  const top = f.rows[0];
  const lv = LEVEL[f.level];

  return (
    <section aria-label="Qué tengo que pagar" className="flex min-h-0 flex-col rounded-[20px] border border-line/30 bg-surface p-4 shadow-card">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-sm font-bold">Qué tengo que pagar</h2>
        {/* Cuenta con la que se paga al tildar (la última usada para gastos fijos). */}
        {tab === "este" && items.length > 0 && !allPaid && (
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cuenta para pagar" title="Pagar con"
            className="max-w-full rounded-lg border border-line/50 bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">
            {accounts.map((a) => <option key={a.id} value={a.id}>Pagar con {a.name}</option>)}
          </select>
        )}
      </div>
      <SegmentedControl label="Mes" className="mt-2.5 shrink-0" value={tab} onChange={setTab}
        items={[{ value: "este", label: `Este mes · ${monthLabel}` }, { value: "proximo", label: `Próximo · ${f.monthLabel}` }]} />

      {/* Alto mínimo: cambiar de pestaña casi no mueve el resto; nunca se recorta. */}
      <div className="mt-2.5 min-h-[110px] shrink-0">
        {tab === "este" ? (
          items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <p className="text-xs text-sub">No hay gastos fijos que venzan en {monthLabel}.</p>
              <Link href="/gastos-fijos" className="text-xs font-semibold text-primary">Ver gastos fijos ›</Link>
            </div>
          ) : (
            <>
              {allPaid
                ? <p className="text-sm font-bold text-pos">¡Listo! Pagaste todo {monthLabel} 🎉</p>
                : <p className="truncate text-xs leading-snug text-muted">Queda <b className="text-base font-bold leading-none text-white tabular-nums"><Amt>{fmt(left)}</Amt></b> de <span className="tabular-nums"><Amt>{fmt(total)}</Amt></span></p>}
              <ProgressBar pct={pct} color="bg-pos" className="mt-1" label={`Pagado ${pct}% de los gastos fijos de ${monthLabel}`} />
              <div className="mt-2 space-y-2">
                {ordered.slice(0, VISIBLE).map(row)}
              </div>
            </>
          )
        ) : (
          <>
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-muted">Fijos {f.monthLabel}</span>
              <b className="text-base font-bold tabular-nums"><Amt>{f.total}</Amt></b>
            </p>
            <p className={`text-[10px] font-semibold ${lv.cls}`}>{lv.text}</p>
            {top ? (
              <ul className="mt-2 space-y-1.5">
                {f.rows.slice(0, 2).map((r) => (
                  <li key={r.key}>
                    <Link href={r.href} className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate font-semibold">{r.label}{r.raised && <span className="font-normal text-sub"> · con aumento incluido</span>}</span>
                      <span className="shrink-0 font-bold tabular-nums"><Amt>{r.amount}</Amt></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-xs text-sub">No hay cuotas, suscripciones ni gastos fijos para el mes que viene.</p>}
            {f.rows.length > 0 && <button type="button" onClick={() => nextRef.current?.showModal()} aria-haspopup="dialog" className="mt-2 text-xs font-semibold text-primary active:scale-95">Ver todo ›</button>}
          </>
        )}
      </div>

      {/* Una sola línea de badges (no dos botones grandes). */}
      <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 border-t border-line/30 pt-2.5">
        <QuickPaySheet variant="badge" title="Pagar suscripciones" label="Suscripciones" icon="repeat" items={subs} accounts={accounts} defaultAccountId={defaultSubAccount} action={paySub}
          emptyText="No tenés suscripciones activas" createHref="/suscripciones" createLabel="Crear suscripción" />
        {tab === "este" && items.length > VISIBLE
          ? <button type="button" onClick={() => allRef.current?.showModal()} aria-haspopup="dialog" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-tag/50 px-2 py-0.5 text-[10px] font-semibold text-muted active:scale-95">
              Gastos fijos: <span className={pendingCount ? "text-warn" : "text-pos"}>{pendingCount ? `${pendingCount} por pagar` : "Al día"}</span> · ver {items.length} ›
            </button>
          : <Link href="/gastos-fijos" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-tag/50 px-2 py-0.5 text-[10px] font-semibold text-muted active:scale-95">
              Gastos fijos: <span className={pendingCount ? "text-warn" : "text-pos"}>{pendingCount ? `${pendingCount} por pagar` : "Al día"}</span>
            </Link>}
      </div>

      {/* Lista completa del mes (si no entran todas). */}
      <Sheet dref={allRef} title={`Gastos fijos ${monthLabel}`}>
        <p className="mt-1 shrink-0 text-xs text-muted">{allPaid ? "¡Listo! Pagaste todo este mes 🎉" : <>Pagado <Amt>{fmt(paid)}</Amt> de <Amt>{fmt(total)}</Amt> · queda <b className="text-white"><Amt>{fmt(left)}</Amt></b></>}</p>
        <ProgressBar pct={pct} color="bg-pos" className="mt-2 shrink-0" />
        <div className="mt-3 shrink-0">{accountSelect}</div>
        <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pb-1">{ordered.map(row)}</div>
      </Sheet>

      {/* Desglose del mes que viene, con %. Cada fila lleva a su detalle. */}
      <Sheet dref={nextRef} title={`Gastos fijos ${f.monthLabel}`}>
        <p className={`shrink-0 text-xs font-semibold ${lv.cls}`}>{lv.text}</p>
        <ul className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain">
          {f.rows.map((r, i) => (
            <li key={r.key}>
              <Link href={r.href} className="flex items-center gap-3 rounded-xl px-1 py-2 transition hover:bg-tag/30">
                <IconTile icon={r.icon} tone="gray" size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-sm"><b className="truncate font-semibold">{r.label}</b><span className="shrink-0 font-bold tabular-nums"><Amt>{r.amount}</Amt> <span className="text-[10px] font-semibold text-sub">{r.pct}%</span></span></span>
                  {r.raised && <span className="block text-[10px] text-sub">Con aumento incluido</span>}
                  <ProgressBar pct={Math.max(2, r.pct)} color={COLORS[i % COLORS.length]} className="mt-1" />
                </span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-sub" />
              </Link>
            </li>
          ))}
        </ul>
        <dl className="mt-3 shrink-0 space-y-1 border-t border-line/30 pt-3 text-sm">
          <div className="flex justify-between"><dt className="font-semibold">Total fijos {f.monthLabel}</dt><dd className="font-bold tabular-nums"><Amt>{f.total}</Amt></dd></div>
          {f.income && <div className="flex justify-between text-muted"><dt>Ingreso promedio (3 meses)</dt><dd className="tabular-nums"><Amt>{f.income}</Amt></dd></div>}
          {f.remaining && <div className={`flex justify-between font-semibold ${f.remainingNeg ? "text-neg" : "text-pos"}`}><dt>{f.remainingNeg ? "Te faltan" : "Te quedan"}</dt><dd className="tabular-nums"><Amt>{f.remaining}</Amt></dd></div>}
        </dl>
      </Sheet>
    </section>
  );
}
