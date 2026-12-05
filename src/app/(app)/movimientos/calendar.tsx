// Movimientos > Calendario: saldo proyectado de cada día del mes (verde / amarillo / rojo) y el detalle del día elegido.
import Link from "next/link";
import { db } from "@/lib/db";
import { fmt, todayAR } from "@/lib/util";
import { monthCalendar } from "@/lib/calendar";
import MovementRow from "@/components/MovementRow";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import Amt from "@/components/Amt";
import { Icon } from "@/components/ui";

type Search = { mes?: string; dia?: string; quien?: string; cat?: string };
const shift = (ym: string, n: number) => { const d = new Date(ym + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const WEEK = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const LEVEL = { ok: "text-pos", low: "text-warn", neg: "text-neg" } as const;
/** 1.900 -> "1.9k", -120.000 -> "-120k", 1.250.000 -> "1.3M" (para que entre en la celda). */
function short(c: bigint) {
  const p = Number(c) / 100, a = Math.abs(p), s = p < 0 ? "-" : "";
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${s}${Math.round(a)}`;
}

export default async function CalendarView({ m, sp, members, categories }: {
  m: { id: string; householdId: string; name: string; household: { name: string } }; sp: Search;
  members: { id: string; name: string }[]; categories: { id: string; name: string }[];
}) {
  const hid = m.householdId;
  const todayIso = todayAR();
  const current = todayIso.slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : current;
  const dia = sp.dia && sp.dia.startsWith(mes) && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) ? sp.dia : mes === current ? todayIso : `${mes}-01`;
  const quien = members.some((x) => x.id === sp.quien) ? sp.quien : undefined;
  const cat = categories.some((x) => x.id === sp.cat) ? sp.cat : undefined;

  const [cal, dayTx] = await Promise.all([
    monthCalendar(hid, mes),
    db.transaction.findMany({
      where: { householdId: hid, voidedAt: null, date: new Date(dia + "T00:00:00Z"), ...(quien ? { memberId: quien } : {}), ...(cat ? { categoryId: cat } : {}) },
      orderBy: { createdAt: "asc" },
      include: { category: { select: { name: true } }, account: { select: { name: true, currency: true } }, toAccount: { select: { name: true, currency: true } }, member: { select: { name: true } } },
    }),
  ]);
  const keep = { ...(quien ? { quien } : {}), ...(cat ? { cat } : {}) };
  const href = (p: Record<string, string>) => `/movimientos?${new URLSearchParams({ ...keep, ...p })}`;
  const [Y, M] = mes.split("-").map(Number);
  const lead = new Date(Date.UTC(Y, M - 1, 1)).getUTCDay();
  const dayDate = new Date(dia + "T00:00:00Z");
  const scheduled = cal.schedBy.get(dia) ?? [];
  const names = members.map((x) => x.name);
  const monthOpts = Array.from({ length: 25 }, (_, i) => shift(current, i - 12));

  return (
    <div className="space-y-3">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Calendario</h1>
          <p className="truncate text-xs text-muted">{names.length <= 2 ? names.join(" y ") : m.household.name}</p>
        </div>
        <nav aria-label="Vista" className="flex shrink-0 rounded-full bg-surface p-1 text-xs font-semibold shadow-soft">
          <span aria-current="page" className="rounded-full bg-primary px-3 py-1.5 text-white">Calendario</span>
          <Link href={`/movimientos?vista=lista`} className="rounded-full px-3 py-1.5 text-muted hover:text-text">Lista</Link>
        </nav>
      </header>

      <div className="grid grid-cols-2 gap-2">
        <div className="card !p-3"><p className="text-[11px] text-muted">Disponible hoy</p><p className={`text-lg font-extrabold tabular-nums ${cal.availableToday < 0n ? "text-neg" : ""}`}><Amt>{fmt(cal.availableToday)}</Amt></p></div>
        <div className="card !p-3"><p className="text-[11px] text-muted">Proyectado fin de {MONTHS[M - 1].toLowerCase()}</p><p className={`text-lg font-extrabold tabular-nums ${cal.projectedEnd < 0n ? "text-neg" : cal.projectedEnd <= cal.cushion ? "text-warn" : "text-pos"}`}><Amt>{fmt(cal.projectedEnd)}</Amt></p></div>
      </div>

      <section className="card !p-3">
        <div className="flex items-center justify-between gap-2">
          <Link href={href({ mes: shift(mes, -1) })} scroll={false} aria-label="Mes anterior" className="rounded-full p-1.5 hover:bg-bg"><Icon name="chevronLeft" className="h-5 w-5" /></Link>
          <form method="get" action="/movimientos" className="min-w-0">
            {quien && <input type="hidden" name="quien" value={quien} />}
            {cat && <input type="hidden" name="cat" value={cat} />}
            <AutoSubmitSelect name="mes" defaultValue={mes} aria-label="Mes" className="rounded-xl bg-transparent px-2 py-1 text-center text-base font-bold">
              {monthOpts.map((k) => <option key={k} value={k}>{MONTHS[Number(k.slice(5)) - 1]} {k.slice(0, 4)}</option>)}
            </AutoSubmitSelect>
          </form>
          <Link href={href({ mes: shift(mes, 1) })} scroll={false} aria-label="Mes siguiente" className="rounded-full p-1.5 hover:bg-bg"><Icon name="chevronRight" className="h-5 w-5" /></Link>
        </div>
        <div className="mt-2 grid grid-cols-7 text-center text-[11px] font-semibold text-muted">{["D", "L", "M", "M", "J", "V", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
        <ol className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: lead }, (_, i) => <li key={`v${i}`} aria-hidden="true" />)}
          {cal.days.map((c) => {
            const sel = c.iso === dia, isToday = c.iso === todayIso;
            return (
              <li key={c.iso}>
                <Link href={href({ mes, dia: c.iso })} scroll={false} aria-current={sel ? "date" : undefined} aria-label={`${c.day}: saldo ${fmt(c.end)}`}
                  className={`flex h-12 flex-col items-center justify-center rounded-xl border-2 transition ${sel ? "border-mint bg-mint/10" : isToday ? "border-line" : "border-transparent hover:bg-bg"}`}>
                  <span className={`text-sm font-bold leading-none ${isToday ? "text-primary" : ""}`}>{c.day}</span>
                  <span className={`mt-1 text-[10px] font-semibold leading-none tabular-nums ${LEVEL[c.level]} ${c.future ? "opacity-80" : ""}`}><Amt mask="•••">{short(c.end)}</Amt></span>
                </Link>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 flex flex-wrap justify-center gap-x-3 text-[11px] text-muted">
          <span><span className="text-pos">●</span> Saludable</span><span><span className="text-warn">●</span> Bajo el colchón</span><span><span className="text-neg">●</span> Negativo</span>
        </p>
      </section>

      <form method="get" action="/movimientos" className="grid grid-cols-2 gap-2" aria-label="Filtros del día">
        <input type="hidden" name="mes" value={mes} /><input type="hidden" name="dia" value={dia} />
        <AutoSubmitSelect name="quien" defaultValue={quien ?? ""} aria-label="Miembro" className="input !py-1.5 text-sm">
          <option value="">Todos los miembros</option>
          {members.map((p) => <option key={p.id} value={p.id}>{p.id === m.id ? `${p.name} (yo)` : p.name}</option>)}
        </AutoSubmitSelect>
        <AutoSubmitSelect name="cat" defaultValue={cat ?? ""} aria-label="Categoría" className="input !py-1.5 text-sm">
          <option value="">Todas las categorías</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </AutoSubmitSelect>
      </form>

      <section className="card">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-bold">{WEEK[dayDate.getUTCDay()]} {dayDate.getUTCDate()} de {MONTHS[dayDate.getUTCMonth()].toLowerCase()}</h2>
            <p className="text-xs text-muted">Saldo al iniciar el día <b className="tabular-nums text-text"><Amt>{fmt(cal.startOf(dia))}</Amt></b></p>
          </div>
          <Link href={`/movimientos/nuevo?fecha=${dia}`} className="pill shrink-0"><Icon name="plus" className="h-4 w-4" />Agregar</Link>
        </div>
        {dayTx.length === 0 && scheduled.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Sin movimientos este día.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {dayTx.map((t) => <li key={t.id}><MovementRow t={t} compact /></li>)}
            {scheduled.map((s, i) => (
              <li key={`s${i}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 truncate"><span className="mr-1.5 rounded-full bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-muted">{s.kind === "ingreso" ? "Esperado" : "Programado"}</span>{s.name}</span>
                <b className={`shrink-0 tabular-nums ${s.amount < 0n ? "text-neg" : "text-pos"}`}>{s.amount < 0n ? "-" : "+"}<Amt>{fmt(s.amount < 0n ? -s.amount : s.amount)}</Amt></b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
