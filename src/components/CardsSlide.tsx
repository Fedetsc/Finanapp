// Inicio, tarjeta 2: tarjetas de crédito de cada miembro.
// Mide exactamente lo mismo que la tarjeta 1 (el carrusel le da ese alto) y NUNCA scrollea por dentro:
// así el gesto horizontal siempre vuelve a la tarjeta 1. Hasta 2 tarjetas: detalle de cada una;
// con más, un resumen compacto por miembro y "Ver todas" (/tarjetas).
import Link from "next/link";
import { HeroCard, Icon } from "./ui";
import Amt from "./Amt";
import { fmt } from "@/lib/util";

export type CardView = { id: string; name: string; bank: string; toPay: bigint; dueDate: string | null; daysToDue: number | null; closing: string; closingDays: number; dueRaw?: number | null; inst: string | null; limit: bigint; available: bigint };
/** total = lo que hay que pagar en el próximo cierre de todas las tarjetas; nextDue = vencimiento más cercano (dd/mm). */
export type CardsData = { total: bigint; nextDue: string | null; members: { id: string; name: string; cards: CardView[] }[] };

const DETAIL_MAX = 2;
const dueCls = (d: number | null) => (d === null ? "text-sub" : d < 7 ? "font-semibold text-neg" : d < 15 ? "font-semibold text-warn" : "text-sub");
const earliest = <T,>(xs: T[], key: (x: T) => number) => xs.reduce<T | null>((a, x) => (a === null || key(x) < key(a) ? x : a), null);

/** Una tarjeta en 2 líneas: "Visa Santander · Fede — Cierre 28/11: $Y" y "vence · cuota · disponible". Toca = detalle. */
function CardRow({ c, owner }: { c: CardView; owner: string }) {
  const used = c.limit > 0n ? Number(((c.limit - c.available) * 100n) / c.limit) : 0;
  return (
    <Link href={`/tarjetas/${c.id}`} className="block rounded-xl bg-bg/50 px-3 py-1.5 transition hover:bg-bg/80 active:scale-95">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-semibold">{c.name} {c.bank} <span className="font-normal text-sub">· {owner}</span></span>
        <span className="shrink-0 text-xs text-muted">{c.toPay > 0n ? <>Cierre {c.closing}: <b className="text-sm font-bold text-white tabular-nums"><Amt>{fmt(c.toPay)}</Amt></b></> : <>Próximo cierre: <b className="text-white">$0</b></>}</span>
      </span>
      <span className="mt-0.5 flex items-center gap-2 whitespace-nowrap text-[10px] leading-tight">
        {c.toPay > 0n ? <span className={dueCls(c.daysToDue)}>vence {c.dueDate}</span> : <span className="text-sub">Sin vencimientos</span>}
        {c.inst && <span className="truncate text-sub">{c.inst}</span>}
        {c.limit > 0n && (
          <span className="ml-auto flex min-w-0 items-center gap-1.5 text-sub">
            <span className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-tag/50"><span className="block h-full rounded-full bg-pos" style={{ width: `${Math.min(100, Math.max(0, 100 - used))}%` }} /></span>
            <span className="tabular-nums">Disp. <Amt>{fmt(c.available)}</Amt></span>
          </span>
        )}
      </span>
    </Link>
  );
}

/** Más de 2 tarjetas: una línea por miembro (cantidad, a pagar este mes, próximo vencimiento y próximo cierre). */
function MemberSummary({ name, cards }: { name: string; cards: CardView[] }) {
  const toPay = cards.reduce((s, c) => s + c.toPay, 0n);
  const due = earliest(cards.filter((c) => c.daysToDue !== null), (c) => c.daysToDue!);
  const close = earliest(cards, (c) => c.closingDays);
  return (
    <Link href="/tarjetas" className="block rounded-xl bg-bg/50 px-2.5 py-1.5 transition hover:bg-bg/80">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-semibold">{name} · {cards.length} {cards.length === 1 ? "tarjeta" : "tarjetas"}</span>
        <b className="shrink-0 text-sm tabular-nums"><Amt>{fmt(toPay)}</Amt></b>
      </span>
      <span className="flex gap-x-2 overflow-hidden whitespace-nowrap text-[10px] leading-tight">
        {due && <span className={dueCls(due.daysToDue)}>Vence {due.dueDate}</span>}
        {close && <span className="text-sub">Próx. cierre {close.closing} ({close.name})</span>}
      </span>
    </Link>
  );
}

export default function CardsSlide({ data }: { data: CardsData }) {
  const count = data.members.reduce((s, m) => s + m.cards.length, 0);
  const detailed = count <= DETAIL_MAX;
  return (
    <HeroCard className="h-full !p-4" bodyClassName="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-sm font-bold">Tarjetas de crédito</p>
        <Link href="/tarjetas" className="text-xs font-semibold text-primary active:scale-95">Ver todas ›</Link>
      </div>
      {/* Lo más importante: cuánto hay que pagar en el próximo cierre de todas las tarjetas. */}
      <div className="mt-2 shrink-0 rounded-xl bg-primary/10 px-3 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">{data.nextDue ? <>Próximo cierre · vence {data.nextDue}</> : "Próximo cierre: sin vencimientos"}</p>
        <p className="flex items-baseline justify-between gap-2"><span className="text-xs text-muted">Total a pagar</span><b className="text-2xl font-bold leading-tight tabular-nums"><Amt>{fmt(data.total)}</Amt></b></p>
      </div>
      <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-hidden pb-3">
        {data.members.map((m) => (
          m.cards.length === 0 ? (
            <p key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-bg/50 px-2.5 py-0.5 text-[11px] text-muted">
              <span className="truncate">{m.name} no tiene tarjetas</span>
              <Link href="/tarjetas" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-tag/50 px-2 py-0.5 text-[10px] font-semibold text-white"><Icon name="plus" className="h-3 w-3" />Agregar tarjeta</Link>
            </p>
          ) : detailed ? (
            <ul key={m.id} className="space-y-1.5">{m.cards.map((c) => <li key={c.id}><CardRow c={c} owner={m.name} /></li>)}</ul>
          ) : (
            <MemberSummary key={m.id} name={m.name} cards={m.cards} />
          )
        ))}
      </div>
    </HeroCard>
  );
}
