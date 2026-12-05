// Gastos fijos del hogar: aumentos automáticos, pago y total del mes que viene. SOLO servidor.
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { systemCategory, today } from "./billing";
import { addDays, addMonths, nextCycle } from "./dates";
import { todayAR } from "./util";
import { CATEGORY_ICON, CATEGORY_LABEL, amountAt, applyRaise, nextDue, occurrencesIn, percentScaled, type FixedCategory, type RaiseLike } from "./fixed-math";

type RaiseRow = { effectiveDate: Date; kind: "PERCENT" | "AMOUNT"; percent: Prisma.Decimal | null; amount: bigint | null };
export const toRaise = (r: RaiseRow): RaiseLike => ({ effectiveDate: r.effectiveDate, kind: r.kind, percent: percentScaled(r.percent), amount: r.amount ?? 0n });

/**
 * Aplica los aumentos cuya fecha ya llegó (se llama al abrir Inicio o Gastos fijos y antes de pagar).
 * Cada aumento se aplica una sola vez (appliedAt) y guarda el monto anterior y el nuevo como historial.
 */
export async function applyDueRaises(householdId: string, fixedExpenseId?: string) {
  const t = today();
  const due = await db.fixedExpenseRaise.findMany({
    where: { householdId, appliedAt: null, effectiveDate: { lte: t }, ...(fixedExpenseId ? { fixedExpenseId } : {}) },
    orderBy: { effectiveDate: "asc" }, select: { fixedExpenseId: true },
  });
  for (const id of [...new Set(due.map((d) => d.fixedExpenseId))]) {
    await db.$transaction(async (tx) => {
      const fe = await tx.fixedExpense.findUnique({ where: { id }, select: { amount: true, roundTo: true } });
      if (!fe) return;
      const list = await tx.fixedExpenseRaise.findMany({ where: { fixedExpenseId: id, appliedAt: null, effectiveDate: { lte: t } }, orderBy: { effectiveDate: "asc" } });
      let amount = fe.amount;
      for (const r of list) {
        const to = applyRaise(amount, toRaise(r), fe.roundTo);
        // Reserva el aumento: si otro proceso ya lo aplicó, no se aplica dos veces.
        const claimed = await tx.fixedExpenseRaise.updateMany({ where: { id: r.id, appliedAt: null }, data: { appliedAt: new Date(), fromAmount: amount, toAmount: to } });
        if (claimed.count === 1) amount = to;
      }
      if (amount !== fe.amount && amount > 0n) await tx.fixedExpense.update({ where: { id }, data: { amount } });
    });
  }
}

/**
 * Paga un gasto fijo: gasto de hoy (categoría según el tipo, ej. "Alquiler") en una cuenta propia del miembro,
 * y el próximo vencimiento pasa a "vencimiento sugerido + frecuencia". Un pago por gasto y por día.
 */
export async function payFixed(m: { id: string; userId: string; householdId: string }, id: string, accountId: string) {
  await applyDueRaises(m.householdId, id); // si hoy rige un aumento, se paga con el monto nuevo
  const fe = await db.fixedExpense.findUnique({ where: { id } });
  if (!fe || fe.householdId !== m.householdId) throw new Error("Gasto fijo no encontrado");
  if (!fe.isActive) throw new Error("El gasto fijo está pausado");
  const acc = await db.account.findUnique({ where: { id: accountId } });
  if (!acc || acc.householdId !== m.householdId) throw new Error("Elegí una cuenta válida");
  if (acc.ownerMemberId !== m.id) throw new Error("No podés usar la cuenta de otro miembro");
  if (acc.currency !== fe.currency) throw new Error("Esa cuenta es de otra moneda que el gasto");
  const t = today();
  const next = nextDue(fe.nextDueDate, fe.frequency);
  try {
    await db.$transaction(async (tx) => {
      const categoryId = await systemCategory(tx, m.householdId, CATEGORY_LABEL[fe.category]);
      const created = await tx.transaction.create({ data: { householdId: m.householdId, memberId: m.id, accountId: acc.id, categoryId, fixedExpenseId: fe.id, type: "EXPENSE", amount: fe.amount, date: t, description: fe.name.slice(0, 120) } });
      await tx.fixedExpense.update({ where: { id: fe.id }, data: { lastPaidAt: t, nextDueDate: next } });
      await tx.auditLog.create({ data: { householdId: m.householdId, userId: m.userId, action: "PAY", entity: "FixedExpense", entityId: created.id } });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new Error("Este gasto ya se pagó hoy");
    throw e;
  }
  return { fe, next };
}

export type ForecastRow = { key: string; label: string; amount: bigint; href: string; icon: string; raised?: boolean };

/** Primer día del mes que viene y del siguiente (fechas de calendario en UTC). */
export function nextMonthRange() {
  const [y, mo] = todayAR().split("-").map(Number);
  const start = new Date(Date.UTC(y, mo, 1)), end = new Date(Date.UTC(y, mo + 1, 1));
  return { start, end };
}

/**
 * Total de gastos fijos del mes que viene (solo pesos): cuotas de tarjeta que vencen ese mes, suscripciones y
 * gastos fijos (con los aumentos que ya rijan en cada fecha; la luz dividida cuenta solo la factura del mes).
 */
export async function nextMonthFixed(householdId: string) {
  const { start, end } = nextMonthRange();
  const [inst, subs, fixed] = await Promise.all([
    db.installment.aggregate({ where: { status: { not: "PAID" }, dueDate: { gte: start, lt: end }, purchase: { householdId, status: "ACTIVE" } }, _sum: { amount: true } }),
    db.subscription.findMany({ where: { householdId, isActive: true, currency: "ARS" }, select: { id: true, name: true, amount: true, cycle: true, nextPaymentDate: true } }),
    db.fixedExpense.findMany({ where: { householdId, isActive: true, currency: "ARS" }, include: { raises: { where: { appliedAt: null } } } }),
  ]);
  const rows = new Map<string, ForecastRow>();
  const add = (r: Omit<ForecastRow, "amount">, v: bigint) => { if (v <= 0n) return; const x = rows.get(r.key) ?? { ...r, amount: 0n }; x.amount += v; rows.set(r.key, x); };

  add({ key: "cards", label: "Tarjetas (cuotas)", href: "/tarjetas", icon: "card" }, inst._sum.amount ?? 0n);
  for (const s of subs) {
    const n = occurrencesIn(s.nextPaymentDate, start, end, (d) => nextCycle(d, s.cycle, s.nextPaymentDate.getUTCDate())).length;
    // Cada suscripción con su propio link (al tocarla se va a esa, no a la lista general).
    add({ key: s.id, label: s.name, href: `/suscripciones/${s.id}`, icon: "repeat" }, s.amount * BigInt(n));
  }
  for (const f of fixed) {
    const pending = f.raises.map(toRaise);
    const dates = occurrencesIn(f.nextDueDate, start, end, (d) => nextDue(d, f.frequency, f.nextDueDate.getUTCDate()));
    const total = dates.reduce((sum, d) => sum + amountAt(d, f.amount, pending, f.roundTo), 0n);
    const cat = f.category as FixedCategory;
    // Cada gasto fijo con su propio link al detalle (alquiler, luz, expensas...).
    // raised: ese mes ya rige un aumento programado (para mostrar "con aumento incluido").
    const raised = dates.some((d) => amountAt(d, f.amount, pending, f.roundTo) > f.amount);
    add({ key: f.id, label: f.name, href: `/gastos-fijos/${f.id}`, icon: CATEGORY_ICON[cat], raised }, total);
  }
  const list = [...rows.values()].sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0));
  const total = list.reduce((s, r) => s + r.amount, 0n);
  return { start, total, rows: list };
}

/** Ingreso promedio (pesos) de los últimos 3 meses completos. */
export async function avgIncome3m(householdId: string) {
  const [y, mo] = todayAR().split("-").map(Number);
  const from = new Date(Date.UTC(y, mo - 4, 1)), to = new Date(Date.UTC(y, mo - 1, 1));
  const r = await db.transaction.aggregate({ where: { householdId, voidedAt: null, type: "INCOME", account: { currency: "ARS" }, date: { gte: from, lt: to } }, _sum: { amount: true } });
  return (r._sum.amount ?? 0n) / 3n;
}

/** Nivel de alerta del total fijo del mes que viene. */
export function forecastLevel(total: bigint, avgIncome: bigint, disponible: bigint, goal: bigint | null): "ok" | "warn" | "over" {
  if ((avgIncome > 0n && total > avgIncome) || total > disponible) return "over";
  if ((avgIncome > 0n && total * 10n > avgIncome * 7n) || (goal !== null && total > goal)) return "warn";
  return "ok";
}

export const dueSoon = () => addDays(today(), 7);
export { addMonths };

export type MonthItem = { key: string; id: string; name: string; amount: bigint; paid: boolean; due: Date | null };

/**
 * Gastos fijos del mes en curso (pesos), como checklist: lo pagado este mes (tildado) y lo que vence
 * hasta fin de mes y todavía no se pagó (sin tildar; incluye lo atrasado).
 */
export async function thisMonthFixed(householdId: string) {
  const [y, mo] = todayAR().split("-").map(Number);
  const start = new Date(Date.UTC(y, mo - 1, 1)), end = new Date(Date.UTC(y, mo, 1));
  const [fixed, paid] = await Promise.all([
    db.fixedExpense.findMany({ where: { householdId, isActive: true, currency: "ARS" }, orderBy: [{ nextDueDate: "asc" }, { name: "asc" }], include: { raises: { where: { appliedAt: null } } } }),
    db.transaction.groupBy({ by: ["fixedExpenseId"], where: { householdId, voidedAt: null, fixedExpenseId: { not: null }, date: { gte: start, lt: end } }, _sum: { amount: true } }),
  ]);
  const paidOf = new Map(paid.map((p) => [p.fixedExpenseId!, p._sum.amount ?? 0n]));
  const items: MonthItem[] = [];
  for (const f of fixed) {
    const p = paidOf.get(f.id) ?? 0n;
    if (p > 0n) items.push({ key: `${f.id}:pagado`, id: f.id, name: f.name, amount: p, paid: true, due: null });
    if (f.nextDueDate < end) {
      const dates = occurrencesIn(f.nextDueDate, new Date(0), end, (d) => nextDue(d, f.frequency, f.nextDueDate.getUTCDate()));
      const pending = f.raises.map(toRaise);
      const amount = dates.reduce((s, d) => s + amountAt(d, f.amount, pending, f.roundTo), 0n);
      if (amount > 0n) items.push({ key: `${f.id}:pendiente`, id: f.id, name: f.name, amount, paid: false, due: f.nextDueDate });
    }
  }
  const total = items.reduce((s, i) => s + i.amount, 0n);
  const paidTotal = items.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0n);
  return { start, items, total, paidTotal };
}
