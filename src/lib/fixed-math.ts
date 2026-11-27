// Gastos fijos del hogar: cálculos puros (sin base de datos). Montos en centavos (BigInt).
import { addMonths } from "./dates";

export type FixedFrequency = "MONTHLY" | "BIMONTHLY" | "QUARTERLY" | "YEARLY";
export type FixedCategory = "RENT" | "ELECTRICITY" | "BUILDING_FEES" | "INTERNET" | "TAXES" | "INSURANCE" | "OTHER";

export const FREQ_MONTHS: Record<FixedFrequency, number> = { MONTHLY: 1, BIMONTHLY: 2, QUARTERLY: 3, YEARLY: 12 };
export const FREQ_LABEL: Record<FixedFrequency, string> = { MONTHLY: "Mensual", BIMONTHLY: "Bimestral", QUARTERLY: "Trimestral", YEARLY: "Anual" };
export const CATEGORY_LABEL: Record<FixedCategory, string> = {
  RENT: "Alquiler", ELECTRICITY: "Luz", BUILDING_FEES: "Expensas", INTERNET: "Internet", TAXES: "ABL / impuestos", INSURANCE: "Seguro", OTHER: "Otro",
};
export const CATEGORY_ICON: Record<FixedCategory, string> = { RENT: "home", ELECTRICITY: "bolt", BUILDING_FEES: "bank", INTERNET: "repeat", TAXES: "receipt", INSURANCE: "lock", OTHER: "tag" };
export const RAISE_EVERY: Record<number, string> = { 1: "Mensual", 3: "Trimestral", 6: "Semestral", 12: "Anual" };
export const REASON_LABEL = { IPC: "IPC", CONTRACTUAL: "Contractual", OTHER: "Otro" } as const;

/** Próximo vencimiento: misma fecha, `frequency` meses después (31 -> último día si el mes es más corto). */
export const nextDue = (d: Date, f: FixedFrequency, anchorDay = d.getUTCDate()) => addMonths(d, FREQ_MONTHS[f], anchorDay);

/** "15", "8,5", "8.5", "-2" -> porcentaje con 4 decimales (escala 10.000). */
export function parsePercent(s: string): bigint {
  const t = s.trim().replace("%", "").replace(",", ".");
  if (!/^-?\d{1,3}(\.\d{1,4})?$/.test(t)) throw new Error("Escribí el porcentaje, por ejemplo 15 o 8,5");
  const [i, d = ""] = t.replace("-", "").split(".");
  const v = BigInt(i) * 10000n + BigInt((d + "0000").slice(0, 4));
  return t.startsWith("-") ? -v : v;
}
/** Porcentaje guardado (Decimal "15.0000") -> escala 10.000. */
export const percentScaled = (p: { toString(): string } | null | undefined) => (p == null ? 0n : parsePercent(p.toString()));
/** 150000n -> "15"; 85000n -> "8,5". */
export function percentLabel(scaled: bigint) {
  const neg = scaled < 0n, a = neg ? -scaled : scaled;
  const dec = (a % 10000n).toString().padStart(4, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${a / 10000n}${dec ? "," + dec : ""}`;
}

/** Redondea al múltiplo más cercano de `to` (0 = sin redondeo). */
export const roundTo = (v: bigint, to: bigint) => (to > 0n ? ((v + to / 2n) / to) * to : v);

export type RaiseLike = { effectiveDate: Date; kind: "PERCENT" | "AMOUNT"; percent: bigint; amount: bigint };

/** Monto después de un aumento: % (con redondeo a centavos) o suma fija, y después el redondeo elegido. */
export function applyRaise(from: bigint, r: RaiseLike, round: bigint): bigint {
  const raw = r.kind === "PERCENT" ? from + (from * r.percent + 500000n) / 1000000n : from + r.amount;
  return roundTo(raw, round);
}

/** Línea de tiempo: monto actual y cómo queda después de cada aumento pendiente (en orden de fecha). */
export function timeline(current: bigint, pending: RaiseLike[], round: bigint) {
  let amount = current;
  return [...pending].sort((a, b) => +a.effectiveDate - +b.effectiveDate).map((r) => {
    const from = amount;
    amount = applyRaise(amount, r, round);
    return { raise: r, from, to: amount };
  });
}

/** Monto que corresponde a una fecha: aplica los aumentos pendientes con fecha <= `date`. */
export function amountAt(date: Date, current: bigint, pending: RaiseLike[], round: bigint) {
  let a = current;
  for (const s of timeline(current, pending, round)) if (s.raise.effectiveDate <= date) a = s.to;
  return a;
}

/** Fechas de vencimiento que caen en [start, end), empezando en `first` y avanzando con `step`. */
export function occurrencesIn(first: Date, start: Date, end: Date, step: (d: Date) => Date) {
  const out: Date[] = [];
  let d = first;
  for (let i = 0; d < end && i < 400; i++) { if (d >= start) out.push(d); d = step(d); }
  return out;
}

/** Luz: factura de cada mes cuando el bimestre se divide en 2 (redondeo hacia arriba al centavo). */
export const halfUp = (v: bigint) => (v + 1n) / 2n;
export function electricityBill(periodTotal: bigint, kwh: number, split: boolean) {
  return split ? { amount: halfUp(periodTotal), kwh: Math.round(kwh / 2), frequency: "MONTHLY" as const } : { amount: periodTotal, kwh, frequency: "BIMONTHLY" as const };
}
