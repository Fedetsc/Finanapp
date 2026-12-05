import Link from "next/link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { fdate, fmt } from "@/lib/util";
import { iso } from "@/lib/dates";
import { money } from "@/lib/currency";
import { today } from "@/lib/billing";
import { applyDueRaises, toRaise } from "@/lib/fixed";
import { CATEGORY_ICON, CATEGORY_LABEL, FREQ_LABEL, timeline, type FixedCategory } from "@/lib/fixed-math";
import { saveFixed, toggleFixed } from "@/lib/fixed-actions";
import FixedExpenseForm, { type FixedInitial } from "@/components/FixedExpenseForm";
import Err from "@/components/Err";
import HighlightItem from "@/components/HighlightItem";
import Amt from "@/components/Amt";
import { Icon, IconTile, Notice, PageHeader } from "@/components/ui";

const PATH = "/gastos-fijos";

/** Gastos fijos del hogar (alquiler, luz, expensas...). Se pagan desde Inicio («Gastos fijos») o desde el detalle. */
export default async function GastosFijos({ searchParams }: { searchParams: { e?: string; ok?: string; editar?: string; nuevo?: string; ver?: string; id?: string } }) {
  const m = await requireMember();
  await applyDueRaises(m.householdId);
  const all = searchParams.ver === "todos";
  const [accounts, list] = await Promise.all([
    db.account.findMany({ where: { householdId: m.householdId, ownerMemberId: m.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.fixedExpense.findMany({ where: { householdId: m.householdId, ...(all ? {} : { isActive: true }) }, orderBy: [{ isActive: "desc" }, { nextDueDate: "asc" }], include: { raises: { where: { appliedAt: null }, orderBy: { effectiveDate: "asc" } } } }),
  ]);
  const t = today();
  const editing = list.find((f) => f.id === searchParams.editar) ?? null;
  const initial: FixedInitial | null = editing && {
    id: editing.id, name: editing.name, category: editing.category, amount: fmt(editing.amount).slice(1), frequency: editing.frequency, nextDueDate: iso(editing.nextDueDate),
    accountId: editing.accountId ?? "", notes: editing.notes, isActive: editing.isActive,
    kwh: editing.kwhPeriod ? String(editing.kwhPeriod) : "", total: editing.periodTotal ? fmt(editing.periodTotal).slice(1) : "", split: editing.splitBills,
    meterPrev: editing.meterPrev != null ? String(editing.meterPrev) : "", meterCurr: editing.meterCurr != null ? String(editing.meterCurr) : "",
    contractStart: editing.contractStart ? iso(editing.contractStart) : "", raiseEveryMonths: editing.raiseEveryMonths ? String(editing.raiseEveryMonths) : "", raiseBasis: editing.raiseBasis ?? "", roundTo: String(editing.roundTo),
  };
  const showForm = !!editing || searchParams.nuevo === "1" || list.length === 0;
  const monthly = list.filter((f) => f.isActive && f.currency === "ARS").reduce((s, f) => s + (f.amount * BigInt({ MONTHLY: 12, BIMONTHLY: 6, QUARTERLY: 4, YEARLY: 1 }[f.frequency])) / 12n, 0n);

  return (
    <div className="space-y-4">
      <PageHeader back={{ href: "/hogar", label: "Hogar" }} title="Gastos fijos" subtitle="Alquiler, luz, expensas, internet... Nada se paga solo: pagalos desde Inicio cuando vencen."
        right={!showForm ? <Link href={`${PATH}?nuevo=1`} className="btn !px-3.5 !py-2 text-sm"><Icon name="plus" className="h-4 w-4" />Nuevo</Link> : undefined} />
      <Err e={searchParams.e} />
      <HighlightItem id={searchParams.id} prefix="fe-" />
      {searchParams.ok === "eliminado" && <Notice tone="ok">Gasto fijo eliminado. Los pagos hechos siguen en Movimientos.</Notice>}

      {showForm && <FixedExpenseForm key={editing?.id ?? "nuevo"} initial={initial} accounts={accounts} action={saveFixed} cancelHref={list.length ? PATH : undefined} />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Filtrar" className="flex gap-2">
          <Link href={PATH} aria-current={!all ? "page" : undefined} className={`pill ${!all ? "pill-on" : ""}`}>Activos</Link>
          <Link href={`${PATH}?ver=todos`} aria-current={all ? "page" : undefined} className={`pill ${all ? "pill-on" : ""}`}>Todos</Link>
        </nav>
        {monthly > 0n && <p className="text-xs text-muted">≈ <Amt>{fmt(monthly)}</Amt> por mes</p>}
      </div>

      {list.length === 0 ? (
        <p className="card text-center text-sm text-muted">Todavía no hay gastos fijos. Cargá el alquiler, la luz o las expensas.</p>
      ) : (
        <ul className="stagger grid gap-3 md:grid-cols-2">
          {list.map((f) => {
            const cat = f.category as FixedCategory;
            const next = timeline(f.amount, f.raises.map(toRaise), f.roundTo)[0];
            return (
              <li key={f.id} id={`fe-${f.id}`} className={`card scroll-mt-24 space-y-2 transition ${f.isActive ? "" : "opacity-70"}`}>
                <Link href={`${PATH}/${f.id}`} className="flex items-start gap-3">
                  <IconTile icon={CATEGORY_ICON[cat]} tone={cat === "RENT" ? "blue" : cat === "ELECTRICITY" ? "orange" : "gray"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{f.name}</span>
                    <span className="block text-xs text-muted">{CATEGORY_LABEL[cat]} · {FREQ_LABEL[f.frequency]}{f.isActive ? "" : " · Pausado"}</span>
                  </span>
                  <Icon name="chevronRight" className="mt-1 h-4 w-4 text-muted" />
                </Link>
                <p className="text-xl font-semibold tabular-nums"><Amt c={f.currency}>{money(f.amount, f.currency)}</Amt>{cat === "ELECTRICITY" && f.splitBills && <span className="text-sm font-medium text-muted"> / mes</span>}</p>
                {cat === "ELECTRICITY" && f.kwhPeriod && <p className="text-xs text-muted">{f.splitBills ? `${Math.round(f.kwhPeriod / 2)} kWh este mes (${f.kwhPeriod} kWh bimestre)` : `${f.kwhPeriod} kWh por bimestre`}</p>}
                {next && <p className="text-xs font-semibold text-primary">Próximo aumento: {fdate(next.raise.effectiveDate)} → <Amt>{money(next.to, f.currency)}</Amt></p>}
                <p className="text-xs text-muted">Próximo vencimiento: {fdate(f.nextDueDate)}{f.isActive && f.nextDueDate <= t && <span className="ml-1 font-semibold text-warn">· para pagar</span>}</p>
                <div className="flex items-center gap-3 border-t border-line pt-2 text-xs">
                  <Link href={`${PATH}?editar=${f.id}`} className="text-primary">Editar</Link>
                  <form action={toggleFixed}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={PATH} /><button className="text-muted hover:text-text">{f.isActive ? "Pausar" : "Activar"}</button></form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
