import { db } from "./db";

/** Saldo comprometido por tarjeta: cuotas sin pagar de compras activas. */
export async function pendingByCard(cardIds: string[]) {
  if (cardIds.length === 0) return new Map<string, bigint>();
  const rows = await db.installment.findMany({
    where: { status: { not: "PAID" }, purchase: { cardId: { in: cardIds }, status: "ACTIVE" } },
    select: { amount: true, purchase: { select: { cardId: true } } },
  });
  const map = new Map<string, bigint>();
  rows.forEach((r) => map.set(r.purchase.cardId, (map.get(r.purchase.cardId) ?? 0n) + r.amount));
  return map;
}

export const STATUS_LABEL = { PENDING: "Pendiente", AWAITING_CONFIRMATION: "Esperando confirmación", PAID: "Pagada" } as const;
export const STATUS_CLS = { PENDING: "bg-line text-muted", AWAITING_CONFIRMATION: "bg-warn/15 text-warn", PAID: "bg-pos/10 text-pos" } as const;

/** Total a pagar en el próximo resumen de cada tarjeta activa del hogar (cuotas impagas con el vencimiento más cercano). */
export async function nextStatementTotal(householdId: string) {
  const rows = await db.installment.findMany({
    where: { status: { not: "PAID" }, purchase: { householdId, status: "ACTIVE", card: { isActive: true } } },
    select: { amount: true, dueDate: true, purchase: { select: { cardId: true } } },
  });
  const first = new Map<string, number>();
  rows.forEach((r) => { const d = +r.dueDate, c = r.purchase.cardId; if (!first.has(c) || d < first.get(c)!) first.set(c, d); });
  return rows.filter((r) => +r.dueDate === first.get(r.purchase.cardId)).reduce((s, r) => s + r.amount, 0n);
}
