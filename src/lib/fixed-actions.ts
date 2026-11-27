"use server";
// Gastos fijos del hogar: alta/edición, pausar, eliminar, pagar, aumentos programados y lecturas de luz.
// Son del hogar: cualquier miembro los puede editar y pagar (siempre con una cuenta propia).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "./db";
import { requireMember } from "./session";
import { fail } from "./action";
import { fdate, parseDate, toCents } from "./util";
import { money } from "./currency";
import { applyDueRaises, payFixed } from "./fixed";
import { electricityBill, parsePercent, roundTo, type FixedCategory } from "./fixed-math";
import { today } from "./billing";

const PATH = "/gastos-fijos";
const CATS = ["RENT", "ELECTRICITY", "BUILDING_FEES", "INTERNET", "TAXES", "INSURANCE", "OTHER"] as const;
const FREQS = ["MONTHLY", "BIMONTHLY", "QUARTERLY", "YEARLY"] as const;
const opt = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined));
const int = (v: string | undefined, label: string) => { if (v === undefined) return null; if (!/^\d{1,9}$/.test(v.replace(/\./g, ""))) throw new Error(`${label}: escribí un número entero`); return Number(v.replace(/\./g, "")); };
const cents = (v: string | undefined) => (v === undefined ? null : toCents(v.replace("$", "")));

async function ownFixed(id: string, householdId: string) {
  const fe = await db.fixedExpense.findUnique({ where: { id } });
  if (!fe || fe.householdId !== householdId) throw new Error("Gasto fijo no encontrado");
  return fe;
}
const back = (fd: FormData, fallback = PATH) => { const b = String(fd.get("back") ?? ""); return /^\/gastos-fijos(\/[\w-]+)?$/.test(b) ? b : fallback; };

const Form = z.object({
  id: opt, name: z.string().trim().min(1, "Poné un nombre").max(60), category: z.enum(CATS), amount: opt, frequency: z.enum(FREQS).optional(),
  nextDueDate: z.string().min(1, "Poné la fecha del próximo vencimiento"), accountId: opt, notes: z.string().max(300).optional(), isActive: z.literal("on").optional(),
  // Luz
  kwh: opt, total: opt, price: opt, split: z.literal("on").optional(), meterPrev: opt, meterCurr: opt,
  // Alquiler
  contractStart: opt, raiseEveryMonths: opt, raiseBasis: opt, roundTo: opt,
});

export async function saveFixed(fd: FormData) {
  const m = await requireMember();
  let id = "";
  try {
    const f = Form.parse(Object.fromEntries(fd));
    const cat = f.category as FixedCategory;
    const nextDueDate = parseDate(f.nextDueDate);
    if (f.accountId) {
      const acc = await db.account.findUnique({ where: { id: f.accountId } });
      if (!acc || acc.householdId !== m.householdId || acc.ownerMemberId !== m.id) throw new Error("Elegí una cuenta tuya");
    }
    let amount: bigint, frequency = f.frequency ?? "MONTHLY";
    let luz: { kwhPeriod: number; periodTotal: bigint; splitBills: boolean; meterPrev: number | null; meterCurr: number | null } | null = null;
    if (cat === "ELECTRICITY") {
      // kWh del bimestre: de las lecturas del medidor (actual - anterior) o escrito a mano.
      const prev = int(f.meterPrev, "Lectura anterior"), curr = int(f.meterCurr, "Lectura actual");
      if ((prev === null) !== (curr === null)) throw new Error("Cargá las dos lecturas del medidor (anterior y actual)");
      if (prev !== null && curr !== null && curr < prev) throw new Error("La lectura actual tiene que ser mayor que la anterior");
      const kwh = prev !== null && curr !== null ? curr - prev : int(f.kwh, "Consumo (kWh)");
      if (kwh === null || kwh <= 0) throw new Error("Poné el consumo del bimestre en kWh o las lecturas del medidor");
      // Total del bimestre o $ por kWh: con uno se calcula el otro.
      const total = cents(f.total) ?? (f.price ? (toCents(f.price.replace("$", "")) * BigInt(kwh)) : null);
      if (!total || total <= 0n) throw new Error("Poné el total del bimestre o el precio por kWh");
      const split = f.split === "on";
      const bill = electricityBill(total, kwh, split);
      amount = bill.amount; frequency = bill.frequency;
      luz = { kwhPeriod: kwh, periodTotal: total, splitBills: split, meterPrev: prev, meterCurr: curr };
    } else {
      const a = cents(f.amount);
      if (!a || a <= 0n) throw new Error("El importe debe ser mayor a cero");
      amount = a;
    }
    const round = f.roundTo ? BigInt(f.roundTo) : 0n;
    if (![0n, 100000n, 500000n, 1000000n].includes(round)) throw new Error("Redondeo no válido");
    const data = {
      name: f.name, category: cat, amount, frequency, nextDueDate, accountId: f.accountId ?? null, notes: f.notes ?? "", isActive: f.isActive === "on",
      ...(luz ?? {}),
      contractStart: cat === "RENT" && f.contractStart ? parseDate(f.contractStart) : null,
      raiseEveryMonths: cat === "RENT" && f.raiseEveryMonths ? Number(f.raiseEveryMonths) : null,
      raiseBasis: cat === "RENT" ? f.raiseBasis ?? null : null,
      roundTo: cat === "RENT" ? round : 0n,
    };
    await db.$transaction(async (tx) => {
      const prev = f.id ? await tx.fixedExpense.findUnique({ where: { id: f.id } }) : null;
      if (f.id && (!prev || prev.householdId !== m.householdId)) throw new Error("Gasto fijo no encontrado");
      const fe = prev ? await tx.fixedExpense.update({ where: { id: prev.id }, data }) : await tx.fixedExpense.create({ data: { ...data, householdId: m.householdId, memberId: m.id } });
      id = fe.id;
      // Historial de luz: una fila por cada período nuevo o corregido.
      if (luz && (!prev || prev.kwhPeriod !== luz.kwhPeriod || prev.periodTotal !== luz.periodTotal)) {
        await tx.fixedExpenseReading.create({ data: { householdId: m.householdId, fixedExpenseId: fe.id, periodEnd: today(), kwh: luz.kwhPeriod, total: luz.periodTotal, meterPrev: luz.meterPrev, meterCurr: luz.meterCurr } });
      }
      await tx.auditLog.create({ data: { householdId: m.householdId, userId: m.userId, action: prev ? "UPDATE" : "CREATE", entity: "FixedExpense", entityId: fe.id } });
    });
  } catch (e) { fail(back(fd), e instanceof z.ZodError ? new Error(e.issues[0]?.message ?? "Revisá los datos") : e); }
  revalidatePath("/", "layout");
  redirect(`${PATH}/${id}?ok=guardado`);
}

export async function toggleFixed(fd: FormData) {
  const m = await requireMember();
  try {
    const fe = await ownFixed(String(fd.get("id")), m.householdId);
    await db.fixedExpense.update({ where: { id: fe.id }, data: { isActive: !fe.isActive } });
  } catch (e) { fail(back(fd), e); }
  revalidatePath("/", "layout");
  redirect(back(fd));
}

export async function removeFixed(fd: FormData) {
  const m = await requireMember();
  try {
    const fe = await ownFixed(String(fd.get("id")), m.householdId);
    // Los pagos ya hechos quedan en Movimientos (fixedExpenseId pasa a null).
    await db.$transaction([
      db.fixedExpense.delete({ where: { id: fe.id } }),
      db.auditLog.create({ data: { householdId: m.householdId, userId: m.userId, action: "DELETE", entity: "FixedExpense", entityId: fe.id } }),
    ]);
  } catch (e) { fail(back(fd), e); }
  revalidatePath("/", "layout");
  redirect(`${PATH}?ok=eliminado`);
}

export type FixedPayResult = { ok: true; name: string; amount: string; next: string } | { ok: false; error: string };

/** Pago rápido desde Inicio (no navega). */
export async function payFixedQuick(fd: FormData): Promise<FixedPayResult> {
  const m = await requireMember();
  try {
    const { fe, next } = await payFixed(m, String(fd.get("id") ?? ""), String(fd.get("accountId") ?? ""));
    revalidatePath("/", "layout");
    return { ok: true, name: fe.name, amount: money(fe.amount, fe.currency), next: fdate(next) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo pagar" };
  }
}

/** Pagar desde el detalle del gasto. */
export async function payFixedForm(fd: FormData) {
  const m = await requireMember();
  try { await payFixed(m, String(fd.get("id") ?? ""), String(fd.get("accountId") ?? "")); } catch (e) { fail(back(fd), e); }
  revalidatePath("/", "layout");
  redirect(`${back(fd)}?ok=pagado`);
}

const RaiseForm = z.object({ id: opt, fixedExpenseId: z.string().min(1), date: z.string().min(1, "Poné la fecha"), kind: z.enum(["PERCENT", "AMOUNT"]), value: z.string().min(1, "Poné el % o el monto"), reason: z.enum(["IPC", "CONTRACTUAL", "OTHER"]), estimated: z.literal("on").optional() });

/** Agrega o corrige un aumento programado (los ya aplicados no se tocan). Se recalcula todo lo que sigue. */
export async function saveRaise(fd: FormData) {
  const m = await requireMember();
  try {
    const f = RaiseForm.parse(Object.fromEntries(fd));
    const fe = await ownFixed(f.fixedExpenseId, m.householdId);
    const effectiveDate = parseDate(f.date);
    const value = f.kind === "PERCENT" ? { percent: (Number(parsePercent(f.value)) / 10000).toFixed(4), amount: null } : { percent: null, amount: toCents(f.value.replace("$", "")) };
    if (value.amount !== null && value.amount <= 0n) throw new Error("El monto del aumento debe ser mayor a cero");
    const data = { effectiveDate, kind: f.kind, reason: f.reason, estimated: f.estimated === "on", ...value };
    if (f.id) {
      const r = await db.fixedExpenseRaise.findUnique({ where: { id: f.id } });
      if (!r || r.fixedExpenseId !== fe.id) throw new Error("Aumento no encontrado");
      if (r.appliedAt) throw new Error("Ese aumento ya se aplicó: no se puede cambiar");
      await db.fixedExpenseRaise.update({ where: { id: r.id }, data });
    } else {
      await db.fixedExpenseRaise.create({ data: { ...data, householdId: m.householdId, fixedExpenseId: fe.id } });
    }
    await applyDueRaises(m.householdId, fe.id); // si la fecha ya pasó, se aplica ahora
  } catch (e) { fail(back(fd), e instanceof z.ZodError ? new Error(e.issues[0]?.message ?? "Revisá los datos") : e); }
  revalidatePath("/", "layout");
  redirect(`${back(fd)}?ok=aumento#aumentos`);
}

export async function deleteRaise(fd: FormData) {
  const m = await requireMember();
  try {
    const r = await db.fixedExpenseRaise.findUnique({ where: { id: String(fd.get("id") ?? "") } });
    if (!r || r.householdId !== m.householdId) throw new Error("Aumento no encontrado");
    if (r.appliedAt) throw new Error("Ese aumento ya se aplicó: queda en el historial");
    await db.fixedExpenseRaise.delete({ where: { id: r.id } });
  } catch (e) { fail(back(fd), e); }
  revalidatePath("/", "layout");
  redirect(`${back(fd)}#aumentos`);
}

/** "Redondear": ajusta el monto actual al redondeo elegido (o a $1.000 si no hay ninguno). */
export async function roundNow(fd: FormData) {
  const m = await requireMember();
  try {
    const fe = await ownFixed(String(fd.get("id") ?? ""), m.householdId);
    const amount = roundTo(fe.amount, fe.roundTo > 0n ? fe.roundTo : 100000n);
    if (amount <= 0n) throw new Error("El monto redondeado da cero");
    await db.fixedExpense.update({ where: { id: fe.id }, data: { amount } });
  } catch (e) { fail(back(fd), e); }
  revalidatePath("/", "layout");
  redirect(`${back(fd)}?ok=redondeado`);
}

/** Luz: nuevo bimestre (lecturas o kWh + total). Actualiza la factura y queda en el historial. */
export async function addReading(fd: FormData) {
  const m = await requireMember();
  try {
    const fe = await ownFixed(String(fd.get("id") ?? ""), m.householdId);
    if (fe.category !== "ELECTRICITY") throw new Error("Solo para gastos de luz");
    const f = z.object({ kwh: opt, total: opt, price: opt, meterPrev: opt, meterCurr: opt }).parse(Object.fromEntries(fd));
    const prev = int(f.meterPrev, "Lectura anterior"), curr = int(f.meterCurr, "Lectura actual");
    if (prev !== null && curr !== null && curr < prev) throw new Error("La lectura actual tiene que ser mayor que la anterior");
    const kwh = prev !== null && curr !== null ? curr - prev : int(f.kwh, "Consumo (kWh)");
    if (kwh === null || kwh <= 0) throw new Error("Poné el consumo en kWh o las dos lecturas");
    const total = cents(f.total) ?? (f.price ? toCents(f.price.replace("$", "")) * BigInt(kwh) : null);
    if (!total || total <= 0n) throw new Error("Poné el total del bimestre o el precio por kWh");
    const bill = electricityBill(total, kwh, fe.splitBills);
    await db.$transaction([
      db.fixedExpense.update({ where: { id: fe.id }, data: { kwhPeriod: kwh, periodTotal: total, amount: bill.amount, frequency: bill.frequency, meterPrev: prev, meterCurr: curr } }),
      db.fixedExpenseReading.create({ data: { householdId: m.householdId, fixedExpenseId: fe.id, periodEnd: today(), kwh, total, meterPrev: prev, meterCurr: curr } }),
    ]);
  } catch (e) { fail(back(fd), e instanceof z.ZodError ? new Error("Revisá los datos") : e); }
  revalidatePath("/", "layout");
  redirect(`${back(fd)}?ok=lectura#luz`);
}
