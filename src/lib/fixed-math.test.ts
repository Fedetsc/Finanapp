import { describe, expect, it } from "vitest";
import { amountAt, applyRaise, electricityBill, nextDue, occurrencesIn, parsePercent, percentLabel, roundTo, timeline } from "./fixed-math";

const d = (s: string) => new Date(s + "T00:00:00Z");
const pct = (date: string, p: string) => ({ effectiveDate: d(date), kind: "PERCENT" as const, percent: parsePercent(p), amount: 0n });

describe("gastos fijos", () => {
  it("vencimientos según frecuencia", () => {
    expect(nextDue(d("2026-12-10"), "MONTHLY").toISOString().slice(0, 10)).toBe("2027-01-10");
    expect(nextDue(d("2026-12-10"), "BIMONTHLY").toISOString().slice(0, 10)).toBe("2027-02-10");
    expect(nextDue(d("2026-01-31"), "MONTHLY").toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(nextDue(d("2026-11-30"), "QUARTERLY").toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("porcentajes", () => {
    expect(parsePercent("15")).toBe(150000n);
    expect(parsePercent("8,5")).toBe(85000n);
    expect(percentLabel(85000n)).toBe("8,5");
    expect(() => parsePercent("abc")).toThrow();
  });

  it("alquiler: $500.000 +15% en enero y +8% en abril -> $575.000 -> $621.000", () => {
    const steps = timeline(50000000n, [pct("2027-04-01", "8"), pct("2027-01-01", "15")], 0n);
    expect(steps.map((s) => s.to)).toEqual([57500000n, 62100000n]);
    expect(amountAt(d("2026-12-31"), 50000000n, steps.map((s) => s.raise), 0n)).toBe(50000000n);
    expect(amountAt(d("2027-02-01"), 50000000n, steps.map((s) => s.raise), 0n)).toBe(57500000n);
    expect(amountAt(d("2027-04-01"), 50000000n, steps.map((s) => s.raise), 0n)).toBe(62100000n);
  });

  it("redondeo a $1.000 y aumento de monto fijo", () => {
    expect(roundTo(57512345n, 100000n)).toBe(57500000n);
    expect(applyRaise(50000000n, pct("2027-01-01", "7,3"), 100000n)).toBe(53700000n); // 536.500 -> 537.000
    expect(applyRaise(50000000n, { effectiveDate: d("2027-01-01"), kind: "AMOUNT", percent: 0n, amount: 5000000n }, 0n)).toBe(55000000n);
  });

  it("luz: 400 kWh y $80.000 por bimestre -> 2 facturas de $40.000 y 200 kWh", () => {
    expect(electricityBill(8000000n, 400, true)).toEqual({ amount: 4000000n, kwh: 200, frequency: "MONTHLY" });
    expect(electricityBill(8000000n, 400, false)).toEqual({ amount: 8000000n, kwh: 400, frequency: "BIMONTHLY" });
  });

  it("vencimientos que caen en un mes", () => {
    const step = (x: Date) => nextDue(x, "MONTHLY");
    expect(occurrencesIn(d("2026-11-10"), d("2027-01-01"), d("2027-02-01"), step).map((x) => x.toISOString().slice(0, 10))).toEqual(["2027-01-10"]);
    const bi = (x: Date) => nextDue(x, "BIMONTHLY");
    expect(occurrencesIn(d("2026-12-10"), d("2027-01-01"), d("2027-02-01"), bi)).toEqual([]);
  });
});
