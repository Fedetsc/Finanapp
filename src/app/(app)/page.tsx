import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { fdate, fmt, todayAR } from "@/lib/util";
import { refreshInstallments, today } from "@/lib/billing";
import { accountBalances } from "@/lib/balances";
import { currencySymbol, money } from "@/lib/currency";
import { accrueYields } from "@/lib/yields";
import HomeView from "@/components/HomeView";
import Amt from "@/components/Amt";
import { addDays, dayOf } from "@/lib/dates";
import { applyDueRaises, avgIncome3m, forecastLevel, nextMonthFixed, thisMonthFixed } from "@/lib/fixed";
import type { CardsData } from "@/components/CardsSlide";
import { categoryVisual } from "@/lib/visuals";
import { monthGoals } from "@/lib/goals";
import GoalAlerts, { type GoalAlert } from "@/components/GoalAlerts";

/**
 * Inicio: entra entera en la pantalla del celular, sin scroll (100dvh): tarjeta principal compacta,
 * Ingresos/Gastos del mes (tocar = carga rápida) con la barra de % gastado, "Pagar suscripciones"
 * y gastos fijos. Los movimientos están en /movimientos y los gráficos en /resumen.
 */
export default async function Home() {
  const m = await requireMember();
  const hid = m.householdId;
  // Las compras con tarjeta no son movimientos: solo cuentan cuando se paga cada cuota.
  // Rendimientos: si el cron no corrió, se acreditan los días pendientes al entrar.
  // Gastos fijos: los aumentos programados cuya fecha llegó se aplican solos.
  await Promise.all([refreshInstallments(hid), accrueYields(hid), applyDueRaises(hid)]);

  const now = todayAR().slice(0, 7); // mes actual
  const monthStart = new Date(now + "-01T00:00:00Z");
  const nextMonth = new Date(monthStart); nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const monthAgo = new Date(Date.now() - 30 * 86400000);
  const lastOf = (type: "INCOME" | "EXPENSE") => db.transaction.findFirst({ where: { householdId: hid, memberId: m.id, type, voidedAt: null }, orderBy: { createdAt: "desc" }, select: { accountId: true } });
  const [month, balances, vaults, members, accs, goals, subs, lastSubPay, categories, usage, lastExp, lastInc] = await Promise.all([
    // Ingresos y gastos del mes: solo cuentas en ARS (no se mezclan monedas ni se convierte nada).
    db.transaction.groupBy({ by: ["type"], where: { householdId: hid, voidedAt: null, type: { in: ["INCOME", "EXPENSE"] }, account: { currency: "ARS" }, date: { gte: monthStart, lt: nextMonth } }, _sum: { amount: true } }),
    accountBalances(hid),
    db.$queryRaw<{ total: bigint | null }[]>`SELECT COALESCE(SUM("currentAmount"), 0)::bigint AS total FROM "SavingsVault" WHERE "householdId" = ${hid}`,
    db.member.findMany({ where: { householdId: hid }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.account.findMany({ where: { householdId: hid }, orderBy: { name: "asc" }, select: { id: true, name: true, currency: true, ownerMemberId: true } }),
    // Objetivos de gasto del mes (con lo gastado de cada uno).
    monthGoals(hid, Number(now.slice(0, 4)), Number(now.slice(5, 7))),
    // Pago rápido: mis suscripciones activas (solo el dueño las paga), la más cercana primero.
    db.subscription.findMany({ where: { householdId: hid, memberId: m.id, isActive: true }, orderBy: [{ nextPaymentDate: "asc" }, { name: "asc" }], select: { id: true, name: true, amount: true, currency: true, nextPaymentDate: true } }),
    // Cuenta con la que pagué la última suscripción (para el "Pagar con" por defecto).
    db.transaction.findFirst({ where: { householdId: hid, memberId: m.id, subscriptionId: { not: null } }, orderBy: { createdAt: "desc" }, select: { accountId: true } }),
    // Carga rápida (tocar Ingresos/Gastos): categorías, las más usadas del último mes y la última cuenta usada.
    db.category.findMany({ where: { householdId: hid }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.transaction.groupBy({ by: ["categoryId", "type"], where: { householdId: hid, voidedAt: null, type: { in: ["INCOME", "EXPENSE"] }, date: { gte: monthAgo } }, _count: { _all: true } }),
    lastOf("EXPENSE"),
    lastOf("INCOME"),
  ]);

  // Saldos agrupados por moneda: nunca se suman monedas distintas.
  // Disponible (ARS) = saldos de las cuentas en pesos (ya descuentan lo apartado y suman lo retirado).
  // Ahorrado = suma de los sobres (en pesos). Total ARS = Disponible + Ahorrado: apartar no cambia el total.
  const accOf = new Map(accs.map((a) => [a.id, a]));
  const byCurrency = new Map<string, bigint>();
  // Saldo de cada miembro = suma de los saldos de sus cuentas, separado por moneda.
  const byMember = new Map<string, Map<string, bigint>>();
  balances.forEach((v, id) => {
    const a = accOf.get(id);
    const c = a?.currency ?? "ARS";
    byCurrency.set(c, (byCurrency.get(c) ?? 0n) + v);
    if (!a) return;
    const mm = byMember.get(a.ownerMemberId) ?? new Map<string, bigint>();
    mm.set(c, (mm.get(c) ?? 0n) + v);
    byMember.set(a.ownerMemberId, mm);
  });
  const disponible = byCurrency.get("ARS") ?? 0n;
  const ahorrado = vaults[0]?.total ?? 0n;
  const total = disponible + ahorrado;
  // Mes actual en números (MM/YYYY) para la tarjeta principal.
  const monthNum = `${now.slice(5, 7)}/${now.slice(0, 4)}`;
  // "US$ MEP 0,00" -> "US$ 0,00" (sin "MEP"), salvo que también haya dólar oficial y se confundan.
  const shortSymbol = (c: string) => (c === "USD_MEP" && !byCurrency.has("USD") ? "US$" : currencySymbol(c));
  const shortMoney = (v: bigint, c: string) => (c === "USD_MEP" && !byCurrency.has("USD") ? money(v, c).replace("US$ MEP", "US$") : money(v, c));
  const foreignTotals = [...byCurrency].filter(([c]) => c !== "ARS").sort(([a], [b]) => a.localeCompare(b));

  // Primero yo, después los demás.
  const people = [...members.filter((x) => x.id === m.id), ...members.filter((x) => x.id !== m.id)].map((p) => {
    const mm = byMember.get(p.id) ?? new Map<string, bigint>();
    return { ...p, ars: mm.get("ARS") ?? 0n, foreign: [...mm].filter(([c, v]) => c !== "ARS" && v !== 0n).sort(([a], [b]) => a.localeCompare(b)) };
  });

  // Ingresos/gastos solo leen Transaction INCOME/EXPENSE: transferencias y ahorro quedan afuera.
  const inc = month.find((x) => x.type === "INCOME")?._sum.amount ?? 0n;
  const exp = month.find((x) => x.type === "EXPENSE")?._sum.amount ?? 0n;
  const balance = inc - exp;
  // Top 5 por tipo (más usadas en el último mes); si faltan, se completa con las demás, sin repetir las del otro tipo.
  const looksIncome = (n: string) => categoryVisual(n).tone === "green";
  const topFor = (type: "INCOME" | "EXPENSE") => {
    const count = (t: string) => new Map(usage.filter((u) => u.type === t && u.categoryId).map((u) => [u.categoryId!, u._count._all]));
    const mine = count(type), other = count(type === "INCOME" ? "EXPENSE" : "INCOME");
    const used = categories.filter((c) => mine.has(c.id)).sort((a, b) => mine.get(b.id)! - mine.get(a.id)!);
    const rest = categories.filter((c) => !mine.has(c.id) && !other.has(c.id))
      // Sin historial: primero las que "parecen" del tipo (Sueldo para ingresos; Supermercado, Transporte... para gastos).
      .sort((x, y) => Number(looksIncome(y.name) === (type === "INCOME")) - Number(looksIncome(x.name) === (type === "INCOME")));
    return [...used, ...rest].slice(0, 5);
  };
  const quick = { categories, top: { EXPENSE: topFor("EXPENSE"), INCOME: topFor("INCOME") }, lastAccount: { EXPENSE: lastExp?.accountId ?? null, INCOME: lastInc?.accountId ?? null } };
  const ownAccounts = accs.filter((a) => a.ownerMemberId === m.id).map(({ id, name, currency }) => ({ id, name, currency }));
  // "Por pagar" = próximo cobro dentro de los próximos 7 días (o atrasado).
  const weekEnd = addDays(today(), 7);
  const quickSubs = subs.map((s) => ({ id: s.id, name: s.name, amount: money(s.amount, s.currency), currency: s.currency, next: fdate(s.nextPaymentDate), due: s.nextPaymentDate <= weekEnd, href: `/suscripciones/${s.id}` }));
  const defaultPayAccount = ownAccounts.find((a) => a.id === lastSubPay?.accountId)?.id ?? ownAccounts.find((a) => a.currency === subs[0]?.currency)?.id ?? ownAccounts[0]?.id ?? "";

  // Objetivos: la barra de cada miembro se ve para todos; los avisos son del hogar (para todos) y de mi meta (solo para mí).
  const hGoal = goals.find((g) => g.memberId === null);
  const nameOf = new Map(members.map((x) => [x.id, x.name]));
  const mGoals = people.map((p) => goals.find((g) => g.memberId === p.id)).filter((g): g is NonNullable<typeof g> => !!g);
  const myGoal = mGoals.find((g) => g.memberId === m.id);
  const alerts: GoalAlert[] = [...(hGoal ? [hGoal] : []), ...(myGoal ? [myGoal] : [])].flatMap((g) => {
    if (g.level === "ok") return [];
    const who = g.memberId ? "tu objetivo" : "el objetivo del hogar";
    return [{
      key: `${g.id}:${g.level}:${g.amount}`,
      level: g.level,
      title: g.level === "over" ? `Alcanzaste ${who} de gastos de este mes` : `¡Ojo! Ya gastaste el 90% de ${who} de este mes`,
      text: g.level === "over"
        ? <>Gastado <Amt c={g.currency}>{money(g.spent, g.currency)}</Amt> de <Amt c={g.currency}>{money(g.amount, g.currency)}</Amt>.</>
        : <>Te quedan <Amt c={g.currency}>{money(g.remaining, g.currency)}</Amt>.</>,
    }];
  });

  // Gastos fijos, tarjetas de crédito y total fijo del mes que viene.
  const [fixedList, lastFixedPay, cardRows, fc, avgInc, cur] = await Promise.all([
    db.fixedExpense.findMany({ where: { householdId: hid, isActive: true }, orderBy: [{ nextDueDate: "asc" }, { name: "asc" }], select: { id: true, name: true, amount: true, currency: true, nextDueDate: true, category: true, kwhPeriod: true, splitBills: true, accountId: true } }),
    db.transaction.findFirst({ where: { householdId: hid, memberId: m.id, fixedExpenseId: { not: null } }, orderBy: { createdAt: "desc" }, select: { accountId: true } }),
    db.creditCard.findMany({
      where: { householdId: hid, isActive: true }, orderBy: { name: "asc" },
      select: { id: true, name: true, bank: true, limit: true, closingDay: true, dueDay: true, ownerMemberId: true, purchases: { where: { status: "ACTIVE" }, select: { installmentsCount: true, installments: { where: { status: { not: "PAID" } }, select: { amount: true, dueDate: true, closingDate: true, number: true } } } } },
    }),
    nextMonthFixed(hid),
    avgIncome3m(hid),
    thisMonthFixed(hid),
  ]);
  const fixedItems = fixedList.map((f) => ({
    id: f.id, name: f.name, amount: money(f.amount, f.currency), currency: f.currency, next: fdate(f.nextDueDate), due: f.nextDueDate <= weekEnd, href: `/gastos-fijos/${f.id}`,
    detail: f.category === "ELECTRICITY" && f.kwhPeriod ? (f.splitBills ? `${Math.round(f.kwhPeriod / 2)} kWh este mes (${f.kwhPeriod} kWh bimestre)` : `${f.kwhPeriod} kWh bimestre`) : undefined,
  }));
  const defaultFixedAccount = ownAccounts.find((a) => a.id === lastFixedPay?.accountId)?.id ?? ownAccounts.find((a) => a.id === fixedList[0]?.accountId)?.id ?? ownAccounts[0]?.id ?? "";

  // Tarjeta 2: por miembro, lo que vence este mes, vencimiento, cierre, cuotas y límite disponible.
  const t0 = today();
  const nextOnDay = (day: number) => { const d = dayOf(t0.getUTCFullYear(), t0.getUTCMonth(), day); return d >= t0 ? d : dayOf(t0.getUTCFullYear(), t0.getUTCMonth() + 1, day); };
  // Próximo resumen de cada tarjeta (fecha de cierre real, no el mes calendario): las cuotas impagas con el
  // vencimiento más cercano. Ese es el "Total a pagar" de la tarjeta.
  const cardView = (c: (typeof cardRows)[number]) => {
    const unpaid = c.purchases.flatMap((p) => p.installments.map((i) => ({ ...i, count: p.installmentsCount })));
    const first = unpaid.reduce<(typeof unpaid)[number] | null>((a, i) => (!a || i.dueDate < a.dueDate ? i : a), null);
    const stmt = first ? unpaid.filter((i) => +i.dueDate === +first.dueDate) : [];
    const toPay = stmt.reduce((s, i) => s + i.amount, 0n);
    const closing = first ? first.closingDate : nextOnDay(c.closingDay);
    const top = [...stmt].sort((a, b) => (b.amount > a.amount ? 1 : -1))[0];
    const pendingAll = unpaid.reduce((s, i) => s + i.amount, 0n);
    return {
      id: c.id, name: c.name, bank: c.bank, toPay, dueDate: first ? fdate(first.dueDate) : null, daysToDue: first ? Math.round((+first.dueDate - +t0) / 86400000) : null,
      closing: fdate(closing).slice(0, 5), closingDays: Math.round((+closing - +t0) / 86400000), dueRaw: first ? +first.dueDate : null,
      inst: top ? `Cuota ${top.number}/${top.count}${stmt.length > 1 ? ` +${stmt.length - 1}` : ""}` : null,
      limit: c.limit, available: c.limit - pendingAll,
    };
  };
  const allCards = cardRows.map(cardView);
  const nextDue = allCards.reduce<number | null>((a, c) => (c.dueRaw !== null && (a === null || c.dueRaw < a) ? c.dueRaw : a), null);
  const cards: CardsData = {
    members: people.map((p) => ({ id: p.id, name: p.name, cards: allCards.filter((c) => cardRows.find((r) => r.id === c.id)!.ownerMemberId === p.id) })),
    // Total a pagar en el próximo cierre de todas las tarjetas.
    total: allCards.reduce((s, c) => s + c.toPay, 0n),
    nextDue: nextDue === null ? null : fdate(new Date(nextDue)).slice(0, 5),
  };

  // "$575k", "$1,2M": montos cortos para la barra de una línea.
  const short = (c: bigint) => { const p = Number(c / 100n); return p >= 1e6 ? `${(p / 1e6).toFixed(1).replace(".", ",").replace(",0", "")}M` : p >= 1e3 ? `${Math.round(p / 1e3)}k` : `${p}`; };
  // Gastos fijos del mes en curso (checklist) y del mes que sigue + aviso (vs. ingreso promedio de 3 meses, disponible y objetivo del hogar).
  const ml = fc.start.toLocaleDateString("es-AR", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "").replace(" de ", " ");
  const forecast = {
    monthLabel: ml.charAt(0).toUpperCase() + ml.slice(1), total: fmt(fc.total), level: forecastLevel(fc.total, avgInc, disponible, hGoal?.amount ?? null),
    rows: fc.rows.map((r) => ({ key: r.key, label: r.label, amount: fmt(r.amount), short: short(r.amount), pct: fc.total > 0n ? Number((r.amount * 100n) / fc.total) : 0, href: r.href, icon: r.icon })),
    income: avgInc > 0n ? fmt(avgInc) : null, remaining: avgInc > 0n ? fmt(avgInc >= fc.total ? avgInc - fc.total : fc.total - avgInc) : null, remainingNeg: fc.total > avgInc,
  };

  const curLabel = cur.start.toLocaleDateString("es-AR", { month: "short", timeZone: "UTC" }).replace(".", "");
  const checklist = {
    monthLabel: curLabel.charAt(0).toUpperCase() + curLabel.slice(1),
    items: cur.items.map((i) => ({ key: i.key, id: i.id, name: i.name, amount: fmt(i.amount), cents: i.amount.toString(), paid: i.paid, due: i.due ? fdate(i.due).slice(0, 5) : null })),
  };

  return <HomeView v={{ checklist, fixedItems, defaultFixedAccount, forecast, cards, inc, exp, quick, alerts, monthNum, foreignTotals, total, balance, disponible, ahorrado, people, hGoal, mGoals, nameOf, quickSubs, ownAccounts, defaultPayAccount, shortSymbol, shortMoney }} />;
}
