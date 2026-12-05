"use client";
// Inicio, barra 1: gastos fijos del mes en curso. "Queda $X de $Y" + barrita; al tocar, checklist para pagar.
// Tildar un gasto lo paga (crea el gasto en la cuenta elegida) y baja "Queda" al instante.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FixedPayResult } from "@/lib/fixed-actions";
import { Icon } from "./ui";
import Amt from "./Amt";

export type CheckItem = { key: string; id: string; name: string; amount: string; cents: string; paid: boolean; due: string | null };
type Props = {
  monthLabel: string; items: CheckItem[]; accounts: { id: string; name: string }[]; defaultAccountId: string;
  action: (fd: FormData) => Promise<FixedPayResult>;
};

const fmt = (c: bigint) => "$" + (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + (c % 100n).toString().padStart(2, "0");

export default function FixedChecklist({ monthLabel, items, accounts, defaultAccountId, action }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [paying, setPaying] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]); // pagados ahora (antes de que vuelvan los datos del servidor)
  const [error, setError] = useState<{ key: string; text: string } | null>(null);

  const isPaid = (i: CheckItem) => i.paid || done.includes(i.key);
  const total = items.reduce((s, i) => s + BigInt(i.cents), 0n);
  const paid = items.filter(isPaid).reduce((s, i) => s + BigInt(i.cents), 0n);
  const left = total - paid;
  const pct = total > 0n ? Number((paid * 100n) / total) : 0;
  const allPaid = items.length > 0 && left <= 0n;

  async function pay(i: CheckItem) {
    if (isPaid(i) || paying) return;
    setError(null); setPaying(i.key);
    const fd = new FormData(); fd.set("id", i.id); fd.set("accountId", accountId);
    const r = await action(fd);
    setPaying(null);
    if (!r.ok) { setError({ key: i.key, text: r.error }); return; }
    setDone((d) => [...d, i.key]);
    router.refresh(); // saldo de la tarjeta principal y datos del servidor
  }
  const close = () => { const x = ref.current; if (!x?.open || x.classList.contains("closing")) return; x.classList.add("closing"); setTimeout(() => { x.classList.remove("closing"); x.close(); }, 200); };

  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} aria-haspopup="dialog"
        className="w-full shrink-0 rounded-2xl bg-surface px-3 py-1.5 text-left shadow-soft transition active:scale-[.98]">
        <span className="flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-semibold">Fijos {monthLabel}</span>
          {items.length === 0
            ? <span className="text-muted">Sin gastos fijos este mes</span>
            : allPaid
              ? <span className="font-semibold text-pos">¡Listo! Pagaste todo 🎉</span>
              : <span className="shrink-0 text-muted">Queda <b className="tabular-nums text-text"><Amt>{fmt(left)}</Amt></b> de <Amt>{fmt(total)}</Amt></span>}
        </span>
        <span className="mt-1 flex items-center gap-2">
          <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-pos" style={{ width: `${pct}%` }} /></span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted">
            {items.map((i) => <span key={i.key} className={`mr-2 ${isPaid(i) ? "text-pos" : ""}`}>{isPaid(i) ? "☑" : "☐"} {i.name}</span>)}
          </span>
        </span>
      </button>

      <dialog ref={ref} aria-label={`Gastos fijos ${monthLabel}`} className="sheet bg-transparent text-text backdrop:bg-black/50"
        onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="flex max-h-[80dvh] flex-col rounded-t-[28px] bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-fab">
          <span aria-hidden="true" className="mx-auto block h-1.5 w-10 shrink-0 rounded-full bg-line" />
          <div className="mt-3 flex shrink-0 items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Gastos fijos {monthLabel}</h2>
              <p className="text-xs text-muted">{allPaid ? "¡Listo! Pagaste todo este mes 🎉" : <>Pagado <Amt>{fmt(paid)}</Amt> de <Amt>{fmt(total)}</Amt> · queda <b className="text-text"><Amt>{fmt(left)}</Amt></b></>}</p>
            </div>
            <button type="button" onClick={close} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-bg"><Icon name="x" className="h-5 w-5" /></button>
          </div>
          <div className="mt-2 h-1.5 shrink-0 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-pos transition-all" style={{ width: `${pct}%` }} /></div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <p className="text-sm text-muted">No hay gastos fijos que venzan este mes.</p>
              <Link href="/gastos-fijos" className="btn">Ver gastos fijos</Link>
            </div>
          ) : (
            <>
              <label className="mt-3 flex shrink-0 items-center gap-2 text-xs text-muted">Pagar con:
                <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cuenta para pagar" className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-2.5 py-1.5 text-sm font-semibold text-text">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <ul className="mt-2 min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain">
                {items.map((i) => {
                  const ok = isPaid(i);
                  return (
                    <li key={i.key} className="flex items-center gap-3 py-2.5">
                      <button type="button" role="checkbox" aria-checked={ok} disabled={ok || !!paying || !accountId} onClick={() => pay(i)} aria-label={ok ? `${i.name} pagado` : `Pagar ${i.name}`}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition ${ok ? "border-pos bg-pos text-white" : "border-line hover:border-primary"}`}>
                        {ok ? <Icon name="check" className="h-4 w-4" strokeWidth={3} /> : paying === i.key ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-muted/40 border-t-primary" /> : null}
                      </button>
                      <span className="min-w-0 flex-1">
                        <Link href={`/gastos-fijos/${i.id}`} className={`block truncate font-semibold ${ok ? "text-muted line-through" : ""}`}>{i.name}</Link>
                        <span className="block text-xs text-muted">{ok ? "Pagado" : i.due ? `Vence ${i.due}` : "Pendiente"}</span>
                        {error?.key === i.key && <span role="alert" className="block text-xs font-medium text-neg">{error.text}</span>}
                      </span>
                      <b className={`shrink-0 tabular-nums ${ok ? "text-pos" : ""}`}><Amt>{i.amount}</Amt></b>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 shrink-0 text-center text-[11px] text-muted">Tildar = pagar: se crea el gasto en la cuenta elegida y baja su saldo.</p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
