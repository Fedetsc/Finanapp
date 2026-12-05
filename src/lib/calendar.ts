// Calendario de Movimientos: saldo (cuentas en pesos) al final de cada día del mes, real y proyectado. SOLO servidor.
//   - Días hasta hoy: saldo actual menos los movimientos reales posteriores a ese día.
//   - Días desde hoy: además se restan gastos fijos, suscripciones y cuotas de tarjeta programados
//     (lo atrasado cuenta como de hoy) y se suma el ingreso esperado del mes (promedio de 3 meses
//     menos lo ya ingresado), el último día del mes.
import { db } from "./db";
import { accountBalances } from "./balances";
import { today } from "./billing";
import { addDays, nextCycle } from "./dates";
import { amountAt, nextDue, occurrencesIn } from "./fixed-math";
import { avgIncome3m, toRaise } from "./fixed";

export type Scheduled = { date: string; name: string; amount: bigint; kind: "fijo" | "suscripcion" | "cuota" | "ingreso" };
export type DayCell = { iso: string; day: number; end: bigint; future: boolean; level: "ok" | "low" | "neg" };

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function monthCalendar(householdId: string, ym: string) {
  const T = today();
  const S = new Date(ym + "-01T00:00:00Z");
  const E = new Date(Date.UTC(S.getUTCFullYear(), S.getUTCMonth() + 1, 1));
  const from = S < T ? S : T;

  const [accounts, balances, txs, savings, fixed, subs, inst, avgInc] = await Promise.all([
    db.account.findMany({ where: { householdId }, select: { id: true, currency: true } }),
    accountBalances(householdId),
    db.transaction.findMany({ where: { householdId, voidedAt: null, date: { gte: from } }, select: { type: true, amount: true, toAmount: true, date: true, account: { select: { currency: true } }, toAccount: { select: { currency: true } } } }),
    db.savingsMovement.findMany({ where: { householdId, date: { gte: from } }, select: { type: true, amount: true, date: true, account: { select: { currency: true } } } }),
    db.fixedExpense.findMany({ where: { householdId, isActive: true, currency: "ARS" }, include: { raises: { where: { appliedAt: null } } } }),
    db.subscription.findMany({ where: { householdId, isActive: true, currency: "ARS" }, select: { name: true, amount: true, cycle: true, nextPaymentDate: true } }),
    db.installment.findMany({ where: { status: { not: "PAID" }, dueDate: { lt: E }, purchase: { householdId, status: "ACTIVE" } }, select: { amount: true, dueDate: true, number: true, purchase: { select: { description: true, installmentsCount: true } } } }),
    avgIncome3m(householdId),
  ]);
  const ars = new Set(accounts.filter((a) => a.currency === "ARS").map((a) => a.id));
  const balanceNow = [...balances].filter(([id]) => ars.has(id)).reduce((s, [, v]) => s + v, 0n);

  // Efecto de cada movimiento real en el saldo en pesos, por día.
  const real = new Map<string, bigint>();
  const addReal = (d: Date, v: bigint) => { if (v !== 0n) real.set(iso(d), (real.get(iso(d)) ?? 0n) + v); };
  for (const t of txs) {
    let v = 0n;
    if (t.type === "TRANSFER") {
      if (t.account.currency === "ARS") v -= t.amount;
      if (t.toAccount?.currency === "ARS") v += t.toAmount ?? t.amount;
    } else if (t.account.currency === "ARS") v = t.type === "EXPENSE" ? -t.amount : t.amount;
    addReal(t.date, v);
  }
  for (const s of savings) if (s.account.currency === "ARS") addReal(s.date, s.type === "WITHDRAW" ? s.amount : -s.amount);

  // Programado desde hoy hasta fin del mes elegido (si el mes ya pasó, no hay nada programado).
  const sched: Scheduled[] = [];
  if (E > T) {
    const at = (d: Date) => (d < T ? T : d);
    for (const f of fixed) {
      const pending = f.raises.map(toRaise);
      for (const d of occurrencesIn(f.nextDueDate, new Date(0), E, (x) => nextDue(x, f.frequency, f.nextDueDate.getUTCDate())))
        sched.push({ date: iso(at(d)), name: f.name, amount: -amountAt(d, f.amount, pending, f.roundTo), kind: "fijo" });
    }
    for (const s of subs)
      for (const d of occurrencesIn(s.nextPaymentDate, new Date(0), E, (x) => nextCycle(x, s.cycle, s.nextPaymentDate.getUTCDate())))
        sched.push({ date: iso(at(d)), name: s.name, amount: -s.amount, kind: "suscripcion" });
    for (const i of inst) sched.push({ date: iso(at(i.dueDate)), name: `${i.purchase.description} ${i.number}/${i.purchase.installmentsCount}`, amount: -i.amount, kind: "cuota" });
    // Ingreso esperado de cada mes (desde el actual hasta el elegido), el último día del mes.
    if (avgInc > 0n) {
      for (let m = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth(), 1)); m < E; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
        const mEnd = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1));
        const got = txs.filter((t) => t.type === "INCOME" && t.account.currency === "ARS" && t.date >= m && t.date < mEnd).reduce((s, t) => s + t.amount, 0n);
        if (avgInc > got) sched.push({ date: iso(addDays(mEnd, -1)), name: "Ingreso esperado (promedio)", amount: avgInc - got, kind: "ingreso" });
      }
    }
  }
  const schedBy = new Map<string, Scheduled[]>();
  sched.forEach((s) => schedBy.set(s.date, [...(schedBy.get(s.date) ?? []), s]));

  // Saldo al final de un día.
  const realAfter = (d: string) => [...real].filter(([k]) => k > d).reduce((s, [, v]) => s + v, 0n);
  const tIso = iso(T);
  const schedUpTo = (d: string, withIncome = true) => sched.filter((s) => s.date <= d && (withIncome || s.kind !== "ingreso")).reduce((a, s) => a + s.amount, 0n);
  const endOf = (d: string, withIncome = true) => balanceNow - realAfter(d) + (d >= tIso ? schedUpTo(d, withIncome) : 0n);

  const cushion = avgInc / 5n; // "colchón": 20% del ingreso promedio
  const level = (v: bigint): DayCell["level"] => (v < 0n ? "neg" : v <= cushion ? "low" : "ok");
  const days: DayCell[] = [];
  for (let d = S; d < E; d = addDays(d, 1)) { const k = iso(d); const end = endOf(k); days.push({ iso: k, day: d.getUTCDate(), end, future: k > tIso, level: level(end) }); }

  return {
    days, schedBy, cushion, avgInc,
    availableToday: endOf(tIso, false),
    projectedEnd: endOf(iso(addDays(E, -1))),
    startOf: (d: string) => endOf(iso(addDays(new Date(d + "T00:00:00Z"), -1))),
  };
}
