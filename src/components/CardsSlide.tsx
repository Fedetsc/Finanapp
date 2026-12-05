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
const dueCls = (d: number | null) => (d === null ? "text-white/60" : d < 7 ? "font-semibold text-[#FFB3B6]" : d < 15 ? "font-semibold text-[#FDBA74]" : "text-white/60");
const earliest = <T,>(xs: T[], key: (x: T) => number) => xs.reduce<T | null>((a, x) => (a === null || key(x) < key(a) ? x : a), null);

function CardRow({ c }: { c: CardView }) {
  const used = c.limit > 0n ? Number(((c.limit - c.available) * 100n) / c.limit) : 0;
  return (
    <Link href={`/tarjetas/${c.id}`} className="block rounded-xl bg-white/10 px-2.5 py-1 transition hover:bg-white/15">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-semibold">{c.name} {c.bank}</span>
        <b className="shrink-0 text-sm tabular-nums"><Amt>{fmt(c.toPay)}</Amt></b>
      </span>
      <span className="flex gap-x-2 overflow-hidden whitespace-nowrap text-[10px] leading-tight">
        {c.toPay > 0n
          ? <><span className="text-white/75">Cierre {c.closing}: <b className="tabular-nums"><Amt>{fmt(c.toPay)}</Amt></b></span><span className={dueCls(c.daysToDue)}>vence {c.dueDate}</span>{c.inst && <span className="truncate text-white/60">{c.inst}</span>}</>
          : <span className="text-white/60">Próximo cierre: $0 · Sin vencimientos</span>}
      </span>
      {c.limit > 0n && (
        <span className="mt-0.5 flex items-center gap-2 text-[10px] leading-tight text-white/60">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-mint" style={{ width: `${Math.min(100, Math.max(0, 100 - used))}%` }} /></span>
          <span className="shrink-0 tabular-nums">Disp. <Amt>{fmt(c.available)}</Amt></span>
        </span>
      )}
    </Link>
  );
}

/** Más de 2 tarjetas: una línea por miembro (cantidad, a pagar este mes, próximo vencimiento y próximo cierre). */
function MemberSummary({ name, cards }: { name: string; cards: CardView[] }) {
  const toPay = cards.reduce((s, c) => s + c.toPay, 0n);
  const due = earliest(cards.filter((c) => c.daysToDue !== null), (c) => c.daysToDue!);
  const close = earliest(cards, (c) => c.closingDays);
  return (
    <Link href="/tarjetas" className="block rounded-xl bg-white/10 px-2.5 py-1.5 transition hover:bg-white/15">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-semibold">{name} · {cards.length} {cards.length === 1 ? "tarjeta" : "tarjetas"}</span>
        <b className="shrink-0 text-sm tabular-nums"><Amt>{fmt(toPay)}</Amt></b>
      </span>
      <span className="flex gap-x-2 overflow-hidden whitespace-nowrap text-[10px] leading-tight">
        {due && <span className={dueCls(due.daysToDue)}>Vence {due.dueDate}</span>}
        {close && <span className="text-white/60">Próx. cierre {close.closing} ({close.name})</span>}
      </span>
    </Link>
  );
}

export default function CardsSlide({ data }: { data: CardsData }) {
  const count = data.members.reduce((s, m) => s + m.cards.length, 0);
  const detailed = count <= DETAIL_MAX;
  return (
    <HeroCard className="h-full !rounded-[20px] !p-3" bodyClassName="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-xs font-semibold text-white/80">Tarjetas de crédito</p>
        <Link href="/tarjetas" className="text-[11px] font-semibold text-white/70 hover:text-white">Ver todas ›</Link>
      </div>
      {/* Lo más importante: cuánto hay que pagar en el próximo cierre de todas las tarjetas. */}
      <p className="mt-1 flex shrink-0 items-baseline justify-between gap-2 whitespace-nowrap rounded-xl bg-white/15 px-2.5 py-1">
        <span className="min-w-0 truncate text-[11px] text-white/80">{data.nextDue ? <>Próx. cierre · vence <b className="text-white">{data.nextDue}</b></> : "Próximo cierre: sin vencimientos"}</span>
        <span className="shrink-0 text-[11px] text-white/80">Total <b className="text-[15px] text-white tabular-nums"><Amt>{fmt(data.total)}</Amt></b></span>
      </p>
      <div className="mt-1 min-h-0 flex-1 space-y-1 overflow-hidden pb-2">
        {data.members.map((m) => (
          m.cards.length === 0 ? (
            <p key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-2.5 py-0.5 text-[11px] text-white/75">
              <span className="truncate">{m.name} no tiene tarjetas</span>
              <Link href="/tarjetas" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white"><Icon name="plus" className="h-3 w-3" />Agregar tarjeta</Link>
            </p>
          ) : detailed ? (
            <div key={m.id}>
              <p className="text-[10px] leading-tight text-white/60">{m.name}</p>
              <ul className="mt-0.5 space-y-1">{m.cards.map((c) => <li key={c.id}><CardRow c={c} /></li>)}</ul>
            </div>
          ) : (
            <MemberSummary key={m.id} name={m.name} cards={m.cards} />
          )
        ))}
      </div>
    </HeroCard>
  );
}
