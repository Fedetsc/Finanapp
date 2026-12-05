// Proyección de gasto: cálculos puros. Mes 0 = mes actual. Montos en centavos.

export type Plan = { n: number; start: number; load: bigint[] };

/** Carga mensual de una compra: cuotas (cada una en el mes de su vencimiento) sobre un horizonte de H meses. */
export function loadFrom(H: number, months: number[], amounts: bigint[]): bigint[] {
  const out = Array.from({ length: H }, () => 0n);
  months.forEach((mi, i) => { if (mi >= 0 && mi < H) out[mi] += amounts[i]; });
  return out;
}

/** Margen de cada mes: ingreso - gastos ya comprometidos - la compra nueva. */
export const margins = (income: bigint, base: bigint[], load: bigint[]) => base.map((b, i) => income - b - (load[i] ?? 0n));

/** ¿Alcanza? Solo se miran los meses en que la compra pesa (si ya sin la compra un mes no alcanza, no es por ella). */
export function check(income: bigint, base: bigint[], load: bigint[]) {
  const mg = margins(income, base, load);
  const loaded = mg.filter((_, i) => load[i] > 0n);
  const worst = loaded.length ? loaded.reduce((a, b) => (b < a ? b : a)) : 0n;
  return { ok: loaded.every((v) => v >= 0n), worst, margins: mg };
}

export type Verdict =
  | { kind: "yes"; left: bigint }
  | { kind: "better"; options: { n: number; left: bigint }[] }
  | { kind: "no"; over: bigint; wait: { start: number; n: number; per: bigint } | null };

/**
 * Veredicto: si el plan elegido alcanza -> "sí"; si alcanza con más cuotas -> "mejor en N cuotas";
 * si no -> "no", y el primer mes (hasta 12 meses) en que esperando alcanzaría, con la menor cantidad de cuotas posible.
 */
export function verdict(income: bigint, base: bigint[], chosen: Plan, build: (n: number, start: number) => Plan, options = [1, 3, 6, 12]): Verdict {
  const c = check(income, base, chosen.load);
  if (c.ok) return { kind: "yes", left: c.worst };
  const better = options.filter((n) => n > chosen.n).map((n) => ({ n, r: check(income, base, build(n, chosen.start).load) })).filter((x) => x.r.ok);
  if (better.length) return { kind: "better", options: better.map((x) => ({ n: x.n, left: x.r.worst })).sort((a, b) => b.n - a.n) };
  for (let k = chosen.start + 1; k <= chosen.start + 12; k++) {
    for (const n of [chosen.n, ...options.filter((o) => o !== chosen.n)].sort((a, b) => a - b)) {
      const p = build(n, k);
      if (check(income, base, p.load).ok) return { kind: "no", over: -c.worst, wait: { start: k, n, per: p.load.find((v) => v > 0n) ?? 0n } };
    }
  }
  return { kind: "no", over: -c.worst, wait: null };
}
