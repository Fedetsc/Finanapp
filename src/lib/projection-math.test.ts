import { describe, expect, it } from "vitest";
import { check, loadFrom, verdict, type Plan } from "./projection-math";

const H = 24;
const $ = (p: number) => BigInt(Math.round(p * 100));
// Plan simple: n cuotas iguales desde el mes `start` (sin cierre de tarjeta).
const build = (total: bigint) => (n: number, start: number): Plan => {
  const per = total / BigInt(n);
  return { n, start, load: loadFrom(H, Array.from({ length: n }, (_, i) => start + i), Array.from({ length: n }, () => per)) };
};

describe("proyección de gasto", () => {
  it("ingreso $600.000, fijos $500.000 + cuotas $85.927 por 12 meses: $600.000 en 12 cuotas no alcanza -> esperar", () => {
    const base = Array.from({ length: H }, (_, i) => $(500000) + (i < 12 ? $(85927) : 0n));
    const b = build($(600000));
    const v = verdict($(600000), base, b(12, 0), b);
    expect(v.kind).toBe("no");
    if (v.kind !== "no") return;
    expect(v.over).toBe($(35927)); // 600.000 - 500.000 - 85.927 - 50.000
    expect(v.wait).not.toBeNull();
    expect(v.wait!.start).toBeGreaterThanOrEqual(1);
  });

  it("si alcanza, dice cuánto queda por mes", () => {
    const base = Array.from({ length: H }, () => $(300000));
    const b = build($(120000));
    const v = verdict($(600000), base, b(12, 0), b);
    expect(v).toEqual({ kind: "yes", left: $(290000) });
  });

  it("si en 1 pago no alcanza pero en más cuotas sí, sugiere las cuotas", () => {
    const base = Array.from({ length: H }, () => $(500000));
    const b = build($(300000));
    const v = verdict($(600000), base, b(1, 0), b);
    expect(v.kind).toBe("better");
    if (v.kind === "better") expect(v.options.map((o) => o.n)).toEqual([12, 6, 3]);
  });

  it("solo cuentan los meses en que pesa la compra", () => {
    const base = [$(700000), ...Array.from({ length: H - 1 }, () => $(100000))];
    expect(check($(600000), base, loadFrom(H, [2], [$(100000)])).ok).toBe(true);
  });
});
