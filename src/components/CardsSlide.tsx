// Inicio, tarjeta 2: tarjetas de crédito de cada miembro (lo que vence este mes, vencimiento, cierre, cuotas y disponible).
// Ocupa el mismo alto que la tarjeta 1: si hay muchas tarjetas, la lista scrollea por dentro.
import Link from "next/link";
import { HeroCard, Icon } from "./ui";
import Amt from "./Amt";
import { fmt } from "@/lib/util";

export type CardView = { id: string; name: string; bank: string; toPay: bigint; dueDate: string | null; daysToDue: number | null; closing: string; inst: string | null; limit: bigint; available: bigint };
export type CardsData = { total: bigint; members: { id: string; name: string; cards: CardView[] }[] };

const dueCls = (d: number | null) => (d === null ? "text-white/60" : d < 7 ? "font-semibold text-[#FFB3B6]" : d < 15 ? "font-semibold text-[#FDBA74]" : "text-white/60");

export default function CardsSlide({ data }: { data: CardsData }) {
  return (
    <HeroCard className="h-full !rounded-[20px] !p-3" bodyClassName="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-xs font-semibold text-white/80">Tarjetas de crédito</p>
        <Link href="/tarjetas" className="text-[11px] font-semibold text-white/70 hover:text-white">Ver todas ›</Link>
      </div>
      <div className="mt-1.5 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5 [scrollbar-width:thin]">
        {data.members.map((m) => (
          <div key={m.id}>
            <p className="text-[10px] text-white/60">{m.name}</p>
            {m.cards.length === 0 ? (
              <p className="mt-0.5 flex items-center justify-between gap-2 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-white/75">
                {m.name} no tiene tarjetas
                <Link href="/tarjetas" className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white"><Icon name="plus" className="h-3 w-3" />Agregar tarjeta</Link>
              </p>
            ) : (
              <ul className="mt-0.5 space-y-1">
                {m.cards.map((c) => {
                  const used = c.limit > 0n ? Number(((c.limit - c.available) * 100n) / c.limit) : 0;
                  return (
                    <li key={c.id}>
                      <Link href={`/tarjetas/${c.id}`} className="block rounded-xl bg-white/10 px-2.5 py-1.5 transition hover:bg-white/15">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-xs font-semibold">{c.name} {c.bank}</span>
                          <b className="shrink-0 text-[15px] tabular-nums"><Amt>{fmt(c.toPay)}</Amt></b>
                        </span>
                        <span className="flex flex-wrap gap-x-2 text-[10px] leading-tight">
                          <span className={dueCls(c.daysToDue)}>{c.dueDate ? `Vence ${c.dueDate}` : "Sin vencimientos"}</span>
                          <span className="text-white/60">Cierre {c.closing}</span>
                          {c.inst && <span className="text-white/60">{c.inst}</span>}
                        </span>
                        {c.limit > 0n && (
                          <span className="mt-1 flex items-center gap-2 text-[10px] text-white/60">
                            <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-mint" style={{ width: `${Math.min(100, Math.max(0, 100 - used))}%` }} /></span>
                            <span className="shrink-0 tabular-nums">Disp. <Amt>{fmt(c.available)}</Amt> de <Amt>{fmt(c.limit)}</Amt></span>
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
      <p className="mt-1.5 flex shrink-0 items-baseline justify-between border-t border-white/15 pt-1.5 pb-2 text-xs text-white/75">
        Total tarjetas este mes <b className="text-sm text-white tabular-nums"><Amt>{fmt(data.total)}</Amt></b>
      </p>
    </HeroCard>
  );
}
