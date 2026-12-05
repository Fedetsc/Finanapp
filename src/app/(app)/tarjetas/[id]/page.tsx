import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { fail } from "@/lib/action";
import { fdate, fmt, parseDate, toCents, todayAR } from "@/lib/util";
import { dayOf, installmentSchedule, splitAmount } from "@/lib/dates";
import { payInstallments, refreshInstallments, today } from "@/lib/billing";
import { pendingByCard, STATUS_CLS, STATUS_LABEL } from "@/lib/cards";
import Err from "@/components/Err";
import SubmitButton from "@/components/SubmitButton";
import { Notice, PageHeader } from "@/components/ui";
import AdvancePay from "@/components/AdvancePay";
import Amt from "@/components/Amt";

const back = (id: string) => `/tarjetas/${id}`;

/** Tarjeta del hogar cuyo dueño es el miembro actual. */
async function ownCard(id: string, m: { id: string; householdId: string }) {
  const c = await db.creditCard.findUnique({ where: { id } });
  if (!c || c.householdId !== m.householdId) throw new Error("Tarjeta no encontrada");
  if (c.ownerMemberId !== m.id) throw new Error("No podés cargar gastos en la tarjeta de otro miembro");
  return c;
}

async function addPurchase(fd: FormData) {
  "use server";
  const m = await requireMember();
  const cardId = String(fd.get("cardId"));
  try {
    const f = z.object({
      description: z.string().trim().min(1).max(80),
      total: z.string(),
      installments: z.coerce.number().int().min(1, "Entre 1 y 12 cuotas").max(12, "Entre 1 y 12 cuotas"),
      purchaseDate: z.string(),
    }).parse(Object.fromEntries(fd));
    const card = await ownCard(cardId, m);
    if (!card.isActive) throw new Error("La tarjeta está desactivada");
    const total = toCents(f.total);
    if (total <= 0n) throw new Error("El monto debe ser mayor a cero");
    const purchaseDate = parseDate(f.purchaseDate);
    const used = (await pendingByCard([card.id])).get(card.id) ?? 0n;
    if (total > card.limit - used) throw new Error(`Supera el disponible de la tarjeta (${fmt(card.limit - used)})`);

    const amounts = splitAmount(total, f.installments);
    const schedule = installmentSchedule(purchaseDate, card.closingDay, card.dueDay, f.installments);
    await db.$transaction(async (tx) => {
      const p = await tx.creditCardPurchase.create({
        data: {
          cardId: card.id, householdId: m.householdId, memberId: m.id, description: f.description, totalAmount: total, installmentsCount: f.installments, purchaseDate,
          installments: { create: schedule.map((s, i) => ({ ...s, amount: amounts[i] })) },
        },
      });
      await tx.auditLog.create({ data: { householdId: m.householdId, userId: m.userId, action: "CREATE", entity: "CreditCardPurchase", entityId: p.id } });
    });
    // Si la compra es vieja, alguna cuota ya puede estar en un resumen cerrado.
    await refreshInstallments(m.householdId);
  } catch (e) { fail(back(cardId), e instanceof z.ZodError ? new Error(e.issues[0]?.message ?? "Revisá los datos") : e); }
  revalidatePath("/", "layout");
  redirect(`${back(cardId)}?ok=${Date.now()}`);
}

/** Confirmación manual de una cuota cuyo resumen ya cerró. */
async function confirm(fd: FormData) {
  "use server";
  const m = await requireMember();
  const cardId = String(fd.get("cardId"));
  try {
    await payInstallments(m, cardId, [String(fd.get("id"))], String(fd.get("accountId")), true);
  } catch (e) { fail(back(cardId), e); }
  revalidatePath("/", "layout");
  redirect(`${back(cardId)}?pagado=1`);
}

/** Adelantar pago de una o varias cuotas (pendientes o esperando confirmación). */
async function advance(fd: FormData) {
  "use server";
  const m = await requireMember();
  const cardId = String(fd.get("cardId"));
  try {
    const ids = fd.getAll("ids").map(String);
    await payInstallments(m, cardId, ids, String(fd.get("accountId")), false);
  } catch (e) { fail(back(cardId), e); }
  revalidatePath("/", "layout");
  redirect(`${back(cardId)}?pagado=1`);
}

async function cancel(fd: FormData) {
  "use server";
  const m = await requireMember();
  const cardId = String(fd.get("cardId"));
  try {
    const card = await ownCard(cardId, m);
    // Solo compras sin cuotas pagadas: lo pagado ya salió de una cuenta.
    const r = await db.creditCardPurchase.updateMany({ where: { id: String(fd.get("id")), cardId: card.id, status: "ACTIVE", installmentsPaid: 0 }, data: { status: "CANCELLED" } });
    if (r.count !== 1) throw new Error("Solo se puede cancelar una compra activa sin cuotas pagadas");
    await db.auditLog.create({ data: { householdId: m.householdId, userId: m.userId, action: "CANCEL", entity: "CreditCardPurchase", entityId: String(fd.get("id")) } });
  } catch (e) { fail(back(cardId), e); }
  revalidatePath("/", "layout");
}

export default async function Tarjeta({ params, searchParams }: { params: { id: string }; searchParams: { e?: string; ok?: string; pagado?: string } }) {
  const m = await requireMember();
  await refreshInstallments(m.householdId);
  const card = await db.creditCard.findFirst({ where: { id: params.id, householdId: m.householdId }, include: { owner: { select: { name: true } } } });
  if (!card) notFound();
  const own = card.ownerMemberId === m.id;
  const [purchases, accounts, pending] = await Promise.all([
    db.creditCardPurchase.findMany({ where: { cardId: card.id }, orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }], include: { installments: { orderBy: { number: "asc" } }, member: { select: { name: true } } } }),
    own ? db.account.findMany({ where: { householdId: m.householdId, ownerMemberId: m.id, currency: "ARS" }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    pendingByCard([card.id]),
  ]);

  const t = today();
  const endOfMonth = dayOf(t.getUTCFullYear(), t.getUTCMonth(), 31);
  const unpaid = purchases.filter((p) => p.status === "ACTIVE").flatMap((p) => p.installments.filter((i) => i.status !== "PAID").map((i) => ({ ...i, purchase: p })))
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.number - b.number);
  const awaiting = unpaid.filter((i) => i.status === "AWAITING_CONFIRMATION");
  const thisMonth = unpaid.filter((i) => i.dueDate <= endOfMonth).reduce((s, i) => s + i.amount, 0n);
  const used = pending.get(card.id) ?? 0n;
  const label = (i: (typeof unpaid)[number]) => `Cuota ${i.number}/${i.purchase.installmentsCount} · ${i.purchase.description}`;
  const Stat = ({ l, v, c }: { l: string; v: React.ReactNode; c?: string }) => <div className="card"><p className="text-xs text-muted">{l}</p><p className={`mt-1 text-lg font-semibold ${c ?? ""}`}>{v}</p></div>;

  return (
    <div className="space-y-4">
      <PageHeader back={{ href: "/tarjetas", label: "Tarjetas" }} title={<>{card.name}{card.last4 && <span className="text-muted"> ···· {card.last4}</span>}</>} />
      <p className="-mt-3 mb-4 text-sm text-muted">{card.bank} · Cierra el {card.closingDay} · Vence el {card.dueDay}{own ? "" : ` · De ${card.owner.name}`}</p>
      <Err e={searchParams.e} />
      {searchParams.ok && <Notice tone="ok">Gasto en cuotas agregado.</Notice>}
      {searchParams.pagado && <Notice tone="ok">Pago registrado. Ya se descontó de tu cuenta.</Notice>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat l="Límite" v={<Amt>{fmt(card.limit)}</Amt>} />
        <Stat l="Disponible" v={<Amt>{fmt(card.limit - used)}</Amt>} />
        <Stat l="A pagar hasta fin de mes" v={<Amt>{fmt(thisMonth)}</Amt>} c="text-neg" />
        <Stat l="Esperando confirmación" v={String(awaiting.length)} c={awaiting.length ? "text-warn" : ""} />
      </div>

      {own && accounts.length === 0 && <p className="card text-sm text-muted">Para pagar cuotas necesitás <a href="/cuentas" className="text-primary underline">una cuenta tuya en ARS</a>.</p>}

      {awaiting.length > 0 && (
        <section className="card space-y-2">
          <h2 className="text-sm font-medium">Cuotas esperando confirmación</h2>
          <p className="text-xs text-muted">El resumen ya cerró. Confirmá cada cuota cuando la pagues: recién ahí se descuenta de tu cuenta.</p>
          <ul className="divide-y divide-line">
            {awaiting.map((i) => (
              <li key={i.id} className="py-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0"><span className="block truncate">{label(i)}</span><span className="text-xs text-muted">Vence {fdate(i.dueDate)}</span></span>
                  <span className="shrink-0 font-medium"><Amt>{fmt(i.amount)}</Amt></span>
                </div>
                {own && accounts.length > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm text-primary">Confirmar pago</summary>
                    <form action={confirm} className="mt-2 flex flex-col gap-2 md:flex-row md:items-end">
                      <input type="hidden" name="cardId" value={card.id} />
                      <input type="hidden" name="id" value={i.id} />
                      <label className="flex-1 text-xs text-muted">¿Con qué cuenta abonaste esta cuota?
                        <select name="accountId" required className="input mt-1">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                      </label>
                      <SubmitButton className="btn" pendingText="Registrando...">Confirmar <Amt>{fmt(i.amount)}</Amt></SubmitButton>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {own && card.isActive && (
        <form id="gasto" key={searchParams.ok} action={addPurchase} className="card grid gap-3 md:grid-cols-2">
          <h2 className="text-sm font-medium md:col-span-2">Agregar gasto en cuotas</h2>
          <input type="hidden" name="cardId" value={card.id} />
          <input name="description" required maxLength={80} placeholder="Descripción (ej. Heladera)" aria-label="Descripción" className="input md:col-span-2" />
          <input name="total" required inputMode="decimal" placeholder="Monto total (ej. 120.000)" aria-label="Monto total" className="input" />
          <select name="installments" aria-label="Cantidad de cuotas" defaultValue="1" className="input">{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} {i ? "cuotas" : "cuota"}</option>)}</select>
          <label className="text-xs text-muted md:col-span-2">Fecha de compra<input name="purchaseDate" type="date" required defaultValue={todayAR()} className="input mt-1" /></label>
          <p className="text-xs text-muted md:col-span-2">No cuenta como gasto ahora: cada cuota se registra como gasto cuando la confirmás o la adelantás.</p>
          <SubmitButton className="btn md:col-span-2" pendingText="Guardando...">Agregar gasto</SubmitButton>
        </form>
      )}

      {own && accounts.length > 0 && unpaid.length > 0 && (
        <details className="card" id="adelantar">
          <summary className="cursor-pointer text-sm font-medium">Adelantar pago</summary>
          <div className="mt-3">
            <AdvancePay action={advance} cardId={card.id} accounts={accounts}
              items={unpaid.map((i) => ({ id: i.id, label: label(i), detail: `Vence ${fdate(i.dueDate)} · ${STATUS_LABEL[i.status]}`, cents: i.amount.toString() }))} />
          </div>
        </details>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Compras</h2>
        {purchases.length === 0 ? (
          <p className="card text-center text-sm text-muted">Todavía no hay compras en esta tarjeta.</p>
        ) : purchases.map((p) => (
          <article key={p.id} className={`rounded-[20px] border border-line/30 bg-surface px-4 py-3 shadow-card ${p.status === "CANCELLED" ? "opacity-60" : ""}`}>
            {/* Línea 1: compra, total y cuotas pagadas. Línea 2: solo la próxima cuota + "Ver cuotas ›". */}
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-semibold"><span className={p.status === "CANCELLED" ? "line-through" : ""}>{p.description}</span> <span className="text-xs font-medium text-sub">· {p.status === "CANCELLED" ? "Cancelada" : `${p.installmentsPaid}/${p.installmentsCount} pagadas`}</span></p>
              <p className="shrink-0 text-sm font-bold tabular-nums"><Amt>{fmt(p.totalAmount)}</Amt></p>
            </div>
            {p.status !== "CANCELLED" && (() => {
              const next = p.installments.find((i) => i.status !== "PAID");
              return (
                <details className="group mt-1 text-xs">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                    {next
                      ? <span className="min-w-0 truncate text-muted">Cuota {next.number}/{p.installmentsCount} · vence {fdate(next.dueDate).slice(0, 5)} · <b className="text-white"><Amt>{fmt(next.amount)}</Amt></b> · <span className={`rounded-[4px] px-1.5 py-0.5 text-[9px] font-bold uppercase ${STATUS_CLS[next.status]}`}>{STATUS_LABEL[next.status]}</span></span>
                      : <span className="font-semibold text-pos">Todas las cuotas pagadas</span>}
                    <span className="shrink-0 font-semibold text-primary"><span className="group-open:hidden">Ver cuotas ›</span><span className="hidden group-open:inline">Ocultar</span></span>
                  </summary>
                  <p className="mt-2 text-[10px] text-sub">Comprada el {fdate(p.purchaseDate)} · {p.member.name}</p>
                  <ul className="mt-1.5 max-h-52 space-y-1.5 overflow-y-auto overscroll-contain rounded-xl bg-bg/60 p-2.5">
                    {p.installments.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-2">
                        <span className="text-muted">Cuota {i.number} · vence {fdate(i.dueDate)}</span>
                        <span className="flex items-center gap-2"><b className="tabular-nums"><Amt>{fmt(i.amount)}</Amt></b><span className={`rounded-[4px] px-1.5 py-0.5 text-[9px] font-bold uppercase ${STATUS_CLS[i.status]}`}>{STATUS_LABEL[i.status]}</span></span>
                      </li>
                    ))}
                  </ul>
                  {own && p.status === "ACTIVE" && p.installmentsPaid === 0 && (
                    <form action={cancel} className="mt-2"><input type="hidden" name="cardId" value={card.id} /><input type="hidden" name="id" value={p.id} /><button className="text-xs font-semibold text-sub hover:text-neg">Cancelar compra</button></form>
                  )}
                </details>
              );
            })()}
          </article>
        ))}
      </section>
    </div>
  );
}
