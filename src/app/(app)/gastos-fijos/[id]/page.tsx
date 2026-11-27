import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { fdate, fmt } from "@/lib/util";
import { iso } from "@/lib/dates";
import { money } from "@/lib/currency";
import { applyDueRaises, toRaise } from "@/lib/fixed";
import { CATEGORY_ICON, CATEGORY_LABEL, FREQ_LABEL, RAISE_EVERY, REASON_LABEL, percentLabel, percentScaled, timeline, type FixedCategory } from "@/lib/fixed-math";
import { addReading, deleteRaise, payFixedForm, removeFixed, roundNow, saveRaise, toggleFixed } from "@/lib/fixed-actions";
import Err from "@/components/Err";
import Amt from "@/components/Amt";
import SubmitButton from "@/components/SubmitButton";
import { HeroCard, Icon, Notice, PageHeader } from "@/components/ui";

const OK: Record<string, string> = { guardado: "Gasto fijo guardado.", pagado: "Pago registrado: ya está en Movimientos y bajó el saldo de la cuenta.", aumento: "Aumento guardado. La línea de tiempo se recalculó.", redondeado: "Monto redondeado.", lectura: "Bimestre cargado: se actualizó la factura." };
const shortMonth = (d: Date) => d.toLocaleDateString("es-AR", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "");

export default async function GastoFijo({ params, searchParams }: { params: { id: string }; searchParams: { e?: string; ok?: string } }) {
  const m = await requireMember();
  await applyDueRaises(m.householdId, params.id);
  const f = await db.fixedExpense.findFirst({
    where: { id: params.id, householdId: m.householdId },
    include: { raises: { orderBy: { effectiveDate: "asc" } }, readings: { orderBy: { createdAt: "desc" }, take: 12 }, payments: { orderBy: { date: "desc" }, take: 6, include: { account: { select: { name: true } }, member: { select: { name: true } } } } },
  });
  if (!f) notFound();
  const accounts = await db.account.findMany({ where: { householdId: m.householdId, ownerMemberId: m.id, currency: f.currency }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const cat = f.category as FixedCategory;
  const self = `/gastos-fijos/${f.id}`;
  const pending = f.raises.filter((r) => !r.appliedAt);
  const applied = f.raises.filter((r) => r.appliedAt).reverse();
  const steps = timeline(f.amount, pending.map(toRaise), f.roundTo);
  // steps y sortedPending están en el mismo orden de fecha: se asocian por índice.
  const sortedPending = [...pending].sort((a, b) => +a.effectiveDate - +b.effectiveDate);
  const raiseValue = (r: (typeof f.raises)[number]) => (r.kind === "PERCENT" ? `+${percentLabel(percentScaled(r.percent))}%` : `+${money(r.amount ?? 0n, f.currency)}`);

  return (
    <div className="space-y-4">
      <PageHeader back={{ href: "/gastos-fijos", label: "Gastos fijos" }} title={f.name} subtitle={`${CATEGORY_LABEL[cat]} · ${FREQ_LABEL[f.frequency]}${f.isActive ? "" : " · Pausado"}`} />
      <Err e={searchParams.e} />
      {searchParams.ok && OK[searchParams.ok] && <Notice tone="ok">{OK[searchParams.ok]}</Notice>}

      <HeroCard>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-mint"><Icon name={CATEGORY_ICON[cat]} className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white/70">{cat === "ELECTRICITY" && f.splitBills ? "Factura de este mes" : "Monto actual"}</p>
            <p className="text-[30px] font-extrabold leading-none tabular-nums"><Amt c={f.currency}>{money(f.amount, f.currency)}</Amt></p>
          </div>
        </div>
        {cat === "ELECTRICITY" && f.kwhPeriod && <p className="mt-2 text-sm text-white/80">{f.splitBills ? `${Math.round(f.kwhPeriod / 2)} kWh este mes · ${f.kwhPeriod} kWh bimestre (${money(f.periodTotal ?? 0n, f.currency)})` : `${f.kwhPeriod} kWh por bimestre`}</p>}
        {steps[0] && <p className="mt-3 rounded-2xl bg-white/10 px-3 py-2 text-sm font-semibold">Próximo aumento: {fdate(steps[0].raise.effectiveDate)} {sortedPending[0] && raiseValue(sortedPending[0])} → <Amt c={f.currency}>{money(steps[0].to, f.currency)}</Amt>{sortedPending[0]?.estimated ? " (estimado)" : ""}</p>}
        <p className="mt-3 text-xs text-white/70">Próximo vencimiento: {fdate(f.nextDueDate)}{f.lastPaidAt ? ` · Último pago: ${fdate(f.lastPaidAt)}` : ""}</p>
      </HeroCard>

      {f.isActive && (accounts.length ? (
        <form action={payFixedForm} className="card flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={self} />
          <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted">Pagar con:
            <select name="accountId" defaultValue={f.accountId ?? accounts[0].id} className="input !py-2">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
          <SubmitButton className="btn !bg-pos hover:!bg-pos/90" pendingText="Pagando...">Pagar <Amt c={f.currency}>{money(f.amount, f.currency)}</Amt></SubmitButton>
        </form>
      ) : <p className="card text-center text-sm text-muted">Para pagarlo necesitás una cuenta tuya en {f.currency}.</p>)}

      {cat === "RENT" && (
        <section id="aumentos" className="card scroll-mt-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">Aumentos programados</h2>
            <form action={roundNow}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={self} /><button className="pill">Redondear {f.roundTo > 0n ? `a ${money(f.roundTo)}` : "a $1.000"}</button></form>
          </div>
          <p className="text-xs text-muted">
            {f.contractStart ? `Contrato desde ${fdate(f.contractStart)} · ` : ""}{f.raiseEveryMonths ? `Aumento ${RAISE_EVERY[f.raiseEveryMonths]?.toLowerCase() ?? `cada ${f.raiseEveryMonths} meses`}` : ""}{f.raiseBasis ? ` por ${f.raiseBasis === "PERCENT" ? "% fijo" : f.raiseBasis === "AMOUNT" ? "monto fijo" : "IPC"}` : ""}{f.roundTo > 0n ? ` · Redondeo a ${money(f.roundTo)}` : ""}.
            {" "}Cuando llega la fecha, el monto se actualiza solo y queda en el historial. Si el IPC todavía no salió, poné uno estimado y corregilo después.
          </p>

          {/* Línea de tiempo */}
          <ol className="flex flex-wrap items-center gap-1.5 text-sm">
            <li className="rounded-full bg-bg px-2.5 py-1 font-semibold tabular-nums">Hoy <Amt c={f.currency}>{money(f.amount, f.currency)}</Amt></li>
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-1.5"><Icon name="arrowRight" className="h-3.5 w-3.5 text-muted" />
                <span className={`rounded-full px-2.5 py-1 font-semibold tabular-nums ${sortedPending[i]?.estimated ? "bg-warn/10 text-warn" : "bg-primary/10 text-primary"}`}>{shortMonth(s.raise.effectiveDate)} <Amt c={f.currency}>{money(s.to, f.currency)}</Amt>{sortedPending[i]?.estimated ? " (est.)" : ""}</span>
              </li>
            ))}
          </ol>

          {/* Tabla editable: cada fila se guarda sola; los cambios recalculan lo que sigue. */}
          <ul className="divide-y divide-line">
            {sortedPending.map((r, i) => (
              <li key={r.id} className="py-2">
                <form action={saveRaise} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_.8fr_.9fr_.9fr_auto]">
                  <input type="hidden" name="id" value={r.id} /><input type="hidden" name="fixedExpenseId" value={f.id} /><input type="hidden" name="back" value={self} />
                  <label className="text-[11px] text-muted">Fecha<input name="date" type="date" defaultValue={iso(r.effectiveDate)} className="input mt-0.5 !py-1.5 text-sm" /></label>
                  <label className="text-[11px] text-muted">Tipo<select name="kind" defaultValue={r.kind} className="input mt-0.5 !py-1.5 text-sm"><option value="PERCENT">%</option><option value="AMOUNT">Monto $</option></select></label>
                  <label className="text-[11px] text-muted">Valor<input name="value" defaultValue={r.kind === "PERCENT" ? percentLabel(percentScaled(r.percent)) : fmt(r.amount ?? 0n).slice(1)} inputMode="decimal" className="input mt-0.5 !py-1.5 text-sm" /></label>
                  <label className="text-[11px] text-muted">Motivo<select name="reason" defaultValue={r.reason} className="input mt-0.5 !py-1.5 text-sm">{Object.entries(REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <SubmitButton className="btn-ghost !px-3 !py-1.5 text-sm" pendingText="...">Guardar</SubmitButton>
                  <label className="col-span-2 flex items-center gap-2 text-xs text-muted sm:col-span-3"><input type="checkbox" name="estimated" defaultChecked={r.estimated} className="h-4 w-4 accent-[rgb(var(--primary))]" />Estimado (después lo corrijo)</label>
                  <p className="col-span-2 text-right text-xs font-semibold tabular-nums">→ <Amt c={f.currency}>{money(steps[i]?.to ?? 0n, f.currency)}</Amt></p>
                </form>
                <form action={deleteRaise} className="mt-1 text-right"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={self} /><button className="text-[11px] text-muted hover:text-neg">Quitar</button></form>
              </li>
            ))}
          </ul>

          <form action={saveRaise} className="grid grid-cols-2 items-end gap-2 rounded-2xl bg-bg p-3 sm:grid-cols-[1fr_.8fr_.9fr_.9fr_auto]">
            <input type="hidden" name="fixedExpenseId" value={f.id} /><input type="hidden" name="back" value={self} />
            <p className="col-span-2 text-xs font-semibold sm:col-span-5">Agregar aumento</p>
            <label className="text-[11px] text-muted">Fecha<input name="date" type="date" required className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">Tipo<select name="kind" defaultValue={f.raiseBasis === "AMOUNT" ? "AMOUNT" : "PERCENT"} className="input mt-0.5 !py-1.5 text-sm"><option value="PERCENT">%</option><option value="AMOUNT">Monto $</option></select></label>
            <label className="text-[11px] text-muted">Valor<input name="value" required inputMode="decimal" placeholder="15" className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">Motivo<select name="reason" defaultValue={f.raiseBasis === "IPC" || !f.raiseBasis ? "IPC" : "CONTRACTUAL"} className="input mt-0.5 !py-1.5 text-sm">{Object.entries(REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <SubmitButton className="btn !px-3 !py-1.5 text-sm" pendingText="...">Agregar</SubmitButton>
            <label className="col-span-2 flex items-center gap-2 text-xs text-muted sm:col-span-5"><input type="checkbox" name="estimated" className="h-4 w-4 accent-[rgb(var(--primary))]" />Estimado (IPC que todavía no salió)</label>
          </form>

          {applied.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-semibold">Historial</h3>
              <ul className="space-y-1 text-xs text-muted">
                {applied.map((r) => <li key={r.id} className="tabular-nums">{fdate(r.effectiveDate)}: <Amt c={f.currency}>{money(r.fromAmount ?? 0n, f.currency)}</Amt> → <b className="text-text"><Amt c={f.currency}>{money(r.toAmount ?? 0n, f.currency)}</Amt></b> ({raiseValue(r)} {REASON_LABEL[r.reason]})</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {cat === "ELECTRICITY" && (
        <section id="luz" className="card scroll-mt-6 space-y-3">
          <h2 className="font-bold">Consumo de luz</h2>
          <form action={addReading} className="grid grid-cols-2 gap-2 rounded-2xl bg-bg p-3">
            <input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={self} />
            <p className="col-span-2 text-xs text-muted">Nuevo bimestre: cargá las lecturas del medidor (o los kWh) y el total o el $/kWh. La factura se recalcula{f.splitBills ? " dividida en 2 meses" : ""}.</p>
            <label className="text-[11px] text-muted">Lectura anterior<input name="meterPrev" inputMode="numeric" defaultValue={f.meterCurr ?? undefined} className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">Lectura actual<input name="meterCurr" inputMode="numeric" className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">o kWh del bimestre<input name="kwh" inputMode="numeric" className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">Total del bimestre ($)<input name="total" inputMode="decimal" className="input mt-0.5 !py-1.5 text-sm" /></label>
            <label className="text-[11px] text-muted">o $ por kWh<input name="price" inputMode="decimal" className="input mt-0.5 !py-1.5 text-sm" /></label>
            <SubmitButton className="btn self-end !py-2 text-sm" pendingText="...">Cargar bimestre</SubmitButton>
          </form>
          {f.readings.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {f.readings.map((r, i) => {
                const older = f.readings[i + 1];
                const diff = older && older.kwh ? Math.round(((r.kwh - older.kwh) / older.kwh) * 100) : null;
                return (
                  <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                    <span><b className="tabular-nums">{r.kwh} kWh</b> <span className="text-xs text-muted">· {fdate(r.periodEnd)}{r.meterCurr != null ? ` · medidor ${r.meterPrev}→${r.meterCurr}` : ""}</span></span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {diff !== null && diff !== 0 && <span className={`text-xs font-semibold ${diff > 0 ? "text-neg" : "text-pos"}`}>{diff > 0 ? "↑" : "↓"} {Math.abs(diff)}%</span>}
                      <Amt c={f.currency}>{money(r.total, f.currency)}</Amt>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {f.payments.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-bold">Últimos pagos</h2>
          <ul className="divide-y divide-line text-sm">
            {f.payments.map((p) => <li key={p.id} className="flex justify-between gap-2 py-2"><span className="text-muted">{fdate(p.date)} · {p.account.name} · {p.member.name}{p.voidedAt ? " · Anulado" : ""}</span><b className="tabular-nums"><Amt c={f.currency}>{money(p.amount, f.currency)}</Amt></b></li>)}
          </ul>
        </section>
      )}

      {f.notes && <p className="card text-sm text-muted">{f.notes}</p>}

      <div className="flex flex-wrap items-center gap-3 px-1 text-sm">
        <Link href={`/gastos-fijos?editar=${f.id}`} className="font-semibold text-primary">Editar</Link>
        <form action={toggleFixed}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={self} /><button className="text-muted hover:text-text">{f.isActive ? "Pausar" : "Activar"}</button></form>
        <details className="ml-auto">
          <summary className="cursor-pointer list-none text-muted hover:text-neg">Eliminar</summary>
          <form action={removeFixed} className="mt-1"><input type="hidden" name="id" value={f.id} /><button className="text-neg underline">Confirmar: eliminar</button></form>
        </details>
      </div>
    </div>
  );
}
