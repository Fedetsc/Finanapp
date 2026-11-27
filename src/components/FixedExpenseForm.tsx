"use client";
// Alta/edición de un gasto fijo. Luz: kWh del bimestre (o lecturas del medidor) + total o $/kWh, dividido en 2 facturas.
// Alquiler: datos del contrato y redondeo (los aumentos se cargan en el detalle).
import Link from "next/link";
import { useState } from "react";
import { toCents } from "@/lib/util";
import { CATEGORY_LABEL, FREQ_LABEL, RAISE_EVERY, type FixedCategory } from "@/lib/fixed-math";
import SubmitButton from "./SubmitButton";

export type FixedInitial = {
  id: string; name: string; category: FixedCategory; amount: string; frequency: string; nextDueDate: string; accountId: string; notes: string; isActive: boolean;
  kwh: string; total: string; split: boolean; meterPrev: string; meterCurr: string;
  contractStart: string; raiseEveryMonths: string; raiseBasis: string; roundTo: string;
};

const money = (c: bigint) => "$" + (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + (c % 100n).toString().padStart(2, "0");
const safe = (v: string) => { try { return v.trim() ? toCents(v.replace("$", "")) : null; } catch { return null; } };
const intOf = (v: string) => (/^\d+$/.test(v.replace(/\./g, "")) ? Number(v.replace(/\./g, "")) : null);

export default function FixedExpenseForm({ initial, accounts, action, cancelHref }: {
  initial: FixedInitial | null; accounts: { id: string; name: string }[]; action: (fd: FormData) => Promise<void>; cancelHref?: string;
}) {
  const [cat, setCat] = useState<FixedCategory>(initial?.category ?? "RENT");
  const [kwh, setKwh] = useState(initial?.kwh ?? "");
  const [total, setTotal] = useState(initial?.total ?? "");
  const [price, setPrice] = useState("");
  const [prev, setPrev] = useState(initial?.meterPrev ?? "");
  const [curr, setCurr] = useState(initial?.meterCurr ?? "");
  const [split, setSplit] = useState(initial?.split ?? true);

  // Cálculos en vivo de la luz.
  const fromMeter = intOf(prev) !== null && intOf(curr) !== null ? intOf(curr)! - intOf(prev)! : null;
  const k = fromMeter ?? intOf(kwh);
  const t = safe(total) ?? (safe(price) !== null && k ? safe(price)! * BigInt(k) : null);
  const perKwh = t !== null && k ? t / BigInt(k) : null;

  return (
    <form action={action} className="card grid gap-3 md:grid-cols-2">
      <h2 className="text-sm font-semibold md:col-span-2">{initial ? `Editar ${initial.name}` : "Nuevo gasto fijo"}</h2>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <input name="name" required maxLength={60} defaultValue={initial?.name} placeholder="Nombre (ej. Alquiler depto)" aria-label="Nombre" className="input" />
      <select name="category" value={cat} onChange={(e) => setCat(e.target.value as FixedCategory)} aria-label="Tipo" className="input">
        {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>

      {cat === "ELECTRICITY" ? (
        <fieldset className="grid gap-3 rounded-2xl bg-bg p-3 md:col-span-2 md:grid-cols-2">
          <legend className="sr-only">Consumo de luz</legend>
          <p className="text-xs text-muted md:col-span-2">La factura es bimestral: cargá el consumo y el total del bimestre. Si conocés las lecturas del medidor, los kWh se calculan solos.</p>
          <label className="text-xs text-muted">Lectura anterior<input name="meterPrev" value={prev} onChange={(e) => setPrev(e.target.value)} inputMode="numeric" placeholder="Opcional" className="input mt-1" /></label>
          <label className="text-xs text-muted">Lectura actual<input name="meterCurr" value={curr} onChange={(e) => setCurr(e.target.value)} inputMode="numeric" placeholder="Opcional" className="input mt-1" /></label>
          <label className="text-xs text-muted">Consumo del bimestre (kWh)
            <input name="kwh" value={fromMeter !== null ? String(fromMeter) : kwh} onChange={(e) => setKwh(e.target.value)} readOnly={fromMeter !== null} inputMode="numeric" placeholder="Ej. 400" className="input mt-1" />
          </label>
          <label className="text-xs text-muted">Total del bimestre ($)
            <input name="total" value={total} onChange={(e) => { setTotal(e.target.value); setPrice(""); }} inputMode="decimal" placeholder="Ej. 80.000" className="input mt-1" />
          </label>
          <label className="text-xs text-muted">o $ por kWh
            <input name="price" value={price} onChange={(e) => { setPrice(e.target.value); setTotal(""); }} inputMode="decimal" placeholder={perKwh !== null ? money(perKwh).slice(1) : "Ej. 200"} className="input mt-1" />
          </label>
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
            <input type="checkbox" name="split" checked={split} onChange={(e) => setSplit(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--primary))]" />Facturación bimestral: dividir en 2 facturas mensuales
          </label>
          {k && t ? (
            <p className="rounded-xl bg-surface px-3 py-2 text-sm md:col-span-2">
              {split
                ? <>2 facturas de <b>{money((t + 1n) / 2n)}</b> · {Math.round(k / 2)} kWh por mes ({k} kWh bimestre{perKwh !== null ? ` · ${money(perKwh)}/kWh` : ""})</>
                : <>1 factura de <b>{money(t)}</b> cada 2 meses · {k} kWh{perKwh !== null ? ` · ${money(perKwh)}/kWh` : ""}</>}
            </p>
          ) : null}
        </fieldset>
      ) : (
        <>
          <input name="amount" required inputMode="decimal" defaultValue={initial?.amount} placeholder="Importe (ej. 500.000)" aria-label="Importe" className="input" />
          <select name="frequency" defaultValue={initial?.frequency ?? "MONTHLY"} aria-label="Frecuencia" className="input">
            {Object.entries(FREQ_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </>
      )}

      {cat === "RENT" && (
        <fieldset className="grid gap-3 rounded-2xl bg-bg p-3 md:col-span-2 md:grid-cols-2">
          <legend className="sr-only">Contrato</legend>
          <p className="text-xs text-muted md:col-span-2">Los aumentos (IPC, % fijo o monto) se cargan en el detalle y se aplican solos cuando llega la fecha.</p>
          <label className="text-xs text-muted">Inicio del contrato<input name="contractStart" type="date" defaultValue={initial?.contractStart} className="input mt-1" /></label>
          <label className="text-xs text-muted">Frecuencia de aumento
            <select name="raiseEveryMonths" defaultValue={initial?.raiseEveryMonths || "3"} className="input mt-1">{Object.entries(RAISE_EVERY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="text-xs text-muted">Tipo de aumento
            <select name="raiseBasis" defaultValue={initial?.raiseBasis || "IPC"} className="input mt-1"><option value="IPC">IPC</option><option value="PERCENT">% fijo</option><option value="AMOUNT">Monto fijo</option></select>
          </label>
          <label className="text-xs text-muted">Redondeo al aumentar
            <select name="roundTo" defaultValue={initial?.roundTo || "0"} className="input mt-1"><option value="0">Sin redondeo</option><option value="100000">A $1.000</option><option value="500000">A $5.000</option><option value="1000000">A $10.000</option></select>
          </label>
        </fieldset>
      )}

      <label className="text-xs text-muted">Próximo vencimiento (sugerido)<input name="nextDueDate" type="date" required defaultValue={initial?.nextDueDate} className="input mt-1" /></label>
      <label className="text-xs text-muted">Pagar con (sugerida)
        <select name="accountId" defaultValue={initial?.accountId ?? ""} className="input mt-1"><option value="">Elegir al pagar</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </label>
      <input name="notes" maxLength={300} defaultValue={initial?.notes} placeholder="Notas (opcional)" aria-label="Notas" className="input md:col-span-2" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={initial ? initial.isActive : true} className="h-4 w-4 accent-[rgb(var(--primary))]" />Activo</label>
      <div className="flex gap-2 md:col-span-2">
        <SubmitButton className="btn flex-1" pendingText="Guardando...">{initial ? "Guardar cambios" : "Agregar gasto fijo"}</SubmitButton>
        {cancelHref && <Link href={cancelHref} className="btn-ghost justify-center">Cancelar</Link>}
      </div>
    </form>
  );
}
