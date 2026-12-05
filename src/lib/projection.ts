// Proyección de gasto con datos reales del hogar (pesos). SOLO servidor.
//   base[i] = gastos comprometidos del mes i (0 = mes actual): gastos fijos (con aumentos), suscripciones,
//   cuotas de tarjeta ya compradas y el gasto variable promedio (sin fijos, suscripciones ni cuotas).
//   En el mes actual: lo ya gastado + lo que falta vencer + el variable de los días que quedan.
import { db } from "./db";
import { today } from "./billing";
import { addMonths, dayOf, installmentSchedule, nextCycle, splitAmount } from "./dates";
import { amountAt, nextDue, occurrencesIn } from "./fixed-math";
import { avgIncome3m, toRaise } from "./fixed";
import { loadFrom, type Plan } from "./projection-math";

export const H = 24; // meses que se miran para decidir (el gráfico muestra 6)
const idx = (d: Date, T: Date) => (d.getUTCFullYear() - T.getUTCFullYear()) * 12 + d.getUTCMonth() - T.getUTCMonth();

export async function projectionData(householdId: string) {
  const T = today();
  const m0 = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth(), 1));
  const horizonEnd = addMonths(m0, H, 1);
  const from3 = addMonths(m0, -3, 1);
  const [income, fixed, subs, inst, variable3, spentNow, cards] = await Promise.all([
    avgIncome3m(householdId),
    db.fixedExpense.findMany({ where: { householdId, isActive: true, currency: "ARS" }, include: { raises: { where: { appliedAt: null } } } }),
    db.subscription.findMany({ where: { householdId, isActive: true, currency: "ARS" }, select: { amount: true, cycle: true, nextPaymentDate: true } }),
    db.installment.findMany({ where: { status: { not: "PAID" }, purchase: { householdId, status: "ACTIVE" } }, select: { amount: true, dueDate: true, purchase: { select: { id: true, description: true } } } }),
    db.transaction.aggregate({ where: { householdId, voidedAt: null, type: "EXPENSE", account: { currency: "ARS" }, subscriptionId: null, fixedExpenseId: null, installmentId: null, date: { gte: from3, lt: m0 } }, _sum: { amount: true } }),
    db.transaction.aggregate({ where: { householdId, voidedAt: null, type: "EXPENSE", account: { currency: "ARS" }, date: { gte: m0, lte: T } }, _sum: { amount: true } }),
    db.creditCard.findMany({ where: { householdId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, bank: true, closingDay: true, dueDay: true, owner: { select: { name: true } } } }),
  ]);
  const variable = (variable3._sum.amount ?? 0n) / 3n; // gasto variable promedio por mes
  const base = Array.from({ length: H }, () => 0n);
  const add = (d: Date, v: bigint) => { const i = Math.max(0, idx(d, T)); if (i < H) base[i] += v; };
  // Mes actual: lo ya gastado + lo que vence de hoy en adelante.
  base[0] += spentNow._sum.amount ?? 0n;
  for (const f of fixed) {
    const pending = f.raises.map(toRaise);
    for (const d of occurrencesIn(f.nextDueDate, new Date(0), horizonEnd, (x) => nextDue(x, f.frequency, f.nextDueDate.getUTCDate()))) add(d, amountAt(d, f.amount, pending, f.roundTo));
  }
  for (const s of subs) for (const d of occurrencesIn(s.nextPaymentDate, new Date(0), horizonEnd, (x) => nextCycle(x, s.cycle, s.nextPaymentDate.getUTCDate()))) add(d, s.amount);
  for (const i of inst) add(i.dueDate, i.amount);
  const daysIn = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth() + 1, 0)).getUTCDate();
  base[0] += (variable * BigInt(daysIn - T.getUTCDate() + 1)) / BigInt(daysIn);
  for (let i = 1; i < H; i++) base[i] += variable;

  // Compras en cuotas que terminan: último vencimiento y cuánto liberan por mes.
  const byPurchase = new Map<string, { name: string; last: Date; monthly: bigint }>();
  for (const i of inst) {
    const p = byPurchase.get(i.purchase.id) ?? { name: i.purchase.description, last: i.dueDate, monthly: i.amount };
    if (i.dueDate >= p.last) { p.last = i.dueDate; p.monthly = i.amount; }
    byPurchase.set(i.purchase.id, p);
  }
  const ends = [...byPurchase.values()].map((p) => ({ ...p, idx: idx(p.last, T) })).sort((a, b) => a.idx - b.idx);
  return { T, income, base, variable, daysIn, cards, ends };
}

/** Plan de la compra nueva: con tarjeta (según su cierre: si compra después del cierre, la 1ª cuota va al mes siguiente) o débito. */
export function planBuilder(T: Date, total: bigint, card: { closingDay: number; dueDay: number } | null) {
  return (n: number, start: number): Plan & { first?: { closing: Date; due: Date } } => {
    const date = start === 0 ? T : dayOf(T.getUTCFullYear(), T.getUTCMonth() + start, 1);
    if (!card) return { n: 1, start, load: loadFrom(H, [start], [total]) };
    const sched = installmentSchedule(date, card.closingDay, card.dueDay, n);
    return { n, start, load: loadFrom(H, sched.map((s) => idx(s.dueDate, T)), splitAmount(total, n)), first: { closing: sched[0].closingDate, due: sched[0].dueDate } };
  };
}
