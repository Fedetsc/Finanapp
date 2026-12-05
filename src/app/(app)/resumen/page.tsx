import Link from "next/link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { fmt, todayAR } from "@/lib/util";
import { categoryVisual, monthLabel } from "@/lib/visuals";
import { COLORS, type Slice } from "@/lib/chart-colors";
import { currencyName, money } from "@/lib/currency";
import { BalanceArea, CategoryDonut, MiniBars, MiniDonut, MonthlyBars } from "@/components/Charts";
import { accountBalances } from "@/lib/balances";
import { SegmentedControl } from "@/components/ds";
import ChartCard from "@/components/ChartCard";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import { Empty, Icon, IconTile, PageHeader } from "@/components/ui";
import Amt from "@/components/Amt";

const shift = (ym: string, n: number) => { const d = new Date(ym + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const start = (ym: string) => new Date(ym + "-01T00:00:00Z");
const desc = (a: [string, bigint], b: [string, bigint]) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0);

type Search = { mes?: string; tipo?: string; quien?: string; cat?: string; vista?: string };

/**
 * Resumen compacto (diseño UX Pilot; cuentas en ARS, sin transferencias ni anulados): grilla 2x2 de mini-gráficos
 * que entra sin scrollear; cada uno abre su detalle grande. Pestañas: General (Ing vs Gas, Por categoría,
 * Por miembro, Evolución del saldo) y Miembros (uno por persona).
 * Filtros: mes, gastos/ingresos, miembro y categoría.
 */
export default async function Resumen({ searchParams: sp }: { searchParams: Search }) {
  const m = await requireMember();
  const hid = m.householdId;
  const current = todayAR().slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") && sp.mes! <= current ? sp.mes! : current;
  const income = sp.tipo === "ingresos";
  const type = income ? "INCOME" : "EXPENSE";
  const prev = shift(mes, -1);
  const keys = Array.from({ length: 6 }, (_, i) => shift(mes, i - 5)); // 6 meses que terminan en el elegido

  const [members, categories] = await Promise.all([
    db.member.findMany({ where: { householdId: hid }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.category.findMany({ where: { householdId: hid }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  // Filtros: solo se aceptan valores de este hogar.
  const quien = members.some((x) => x.id === sp.quien) ? sp.quien : undefined;
  const cat = categories.some((x) => x.id === sp.cat) ? sp.cat : undefined;

  const [rows, foreignTx] = await Promise.all([
    db.transaction.findMany({
      where: { householdId: hid, voidedAt: null, type: { in: ["INCOME", "EXPENSE"] }, account: { currency: "ARS" }, date: { gte: start(keys[0]), lt: start(shift(mes, 1)) }, ...(quien ? { memberId: quien } : {}), ...(cat ? { categoryId: cat } : {}) },
      select: { type: true, amount: true, date: true, memberId: true, category: { select: { name: true } } },
    }),
    // Ingresos y gastos del mes en otras monedas: se muestran aparte, cada uno en su moneda.
    db.transaction.findMany({
      where: { householdId: hid, voidedAt: null, type: { in: ["INCOME", "EXPENSE"] }, account: { currency: { not: "ARS" } }, date: { gte: start(mes), lt: start(shift(mes, 1)) }, ...(quien ? { memberId: quien } : {}), ...(cat ? { categoryId: cat } : {}) },
      select: { type: true, amount: true, account: { select: { currency: true } } },
    }),
  ]);
  // Evolución del saldo: saldo de hoy (cuentas en ARS) menos los ingresos y gastos posteriores a cada fin de mes.
  const [arsAccs, netRows, balances] = await Promise.all([
    db.account.findMany({ where: { householdId: hid, currency: "ARS" }, select: { id: true } }),
    db.transaction.findMany({ where: { householdId: hid, voidedAt: null, type: { in: ["INCOME", "EXPENSE"] }, account: { currency: "ARS" }, date: { gte: start(keys[0]) } }, select: { type: true, amount: true, date: true } }),
    accountBalances(hid),
  ]);
  const nowBal = arsAccs.reduce((a, x) => a + (balances.get(x.id) ?? 0n), 0n);
  const balanceAt = (k: string) => { const end = start(shift(k, 1)); return nowBal - netRows.filter((r) => r.date >= end).reduce((a, r) => a + (r.type === "INCOME" ? r.amount : -r.amount), 0n); };
  const evo = keys.map((k) => ({ mes: k.slice(5) + "/" + k.slice(2, 4), cents: balanceAt(k) }));
  const evoPoints = evo.map((e) => ({ mes: e.mes, Saldo: Number(e.cents) / 100 }));
  const evoLast = evo[evo.length - 1].cents, evoFirst = evo[0].cents;
  const evoDiff = evoLast - evoFirst;

  type Row = (typeof rows)[number];
  const inMonth = (k: string) => (r: Row) => r.date.toISOString().startsWith(k);
  const sum = (list: Row[], t: string) => list.filter((r) => r.type === t).reduce((a, r) => a + r.amount, 0n);
  const mesRows = rows.filter(inMonth(mes));
  const typed = mesRows.filter((r) => r.type === type);

  // Por categoría (del tipo elegido) y comparación con el mes anterior.
  const total = sum(mesRows, type);
  const prevTotal = sum(rows.filter(inMonth(prev)), type);
  const byCategory = (list: Row[]) => {
    const map = new Map<string, bigint>();
    list.forEach((r) => { const n = r.category?.name ?? "Sin categoría"; map.set(n, (map.get(n) ?? 0n) + r.amount); });
    return [...map].sort(desc);
  };
  const householdCats = byCategory(typed);
  // Color fijo por categoría (según el orden del total) para que coincida en todos los donuts.
  const colorOf = new Map(householdCats.map(([n], i) => [n, COLORS[i % COLORS.length]]));
  const slices = (cats: [string, bigint][]): (Slice & { cents: bigint })[] => cats.map(([name, v]) => ({ name, cents: v, value: Number(v) / 100, color: colorOf.get(name) ?? COLORS[0] }));
  const cats = slices(householdCats);
  const diff = prevTotal > 0n ? Math.round(Number(((total - prevTotal) * 1000n) / prevTotal) / 10) : null;
  const better = diff !== null && (income ? diff >= 0 : diff <= 0);

  // Ingresos vs. gastos por mes.
  const bars = keys.map((k) => { const l = rows.filter(inMonth(k)); return { mes: k.slice(5) + "/" + k.slice(2, 4), Ingresos: Number(sum(l, "INCOME")) / 100, Gastos: Number(sum(l, "EXPENSE")) / 100 }; });

  // Por miembro: primero yo, después los demás (o solo el miembro filtrado).
  const people = [...members.filter((x) => x.id === m.id), ...members.filter((x) => x.id !== m.id)]
    .filter((p) => !quien || p.id === quien)
    .map((p) => {
      const mine = mesRows.filter((r) => r.memberId === p.id);
      return { ...p, me: p.id === m.id, inc: sum(mine, "INCOME"), exp: sum(mine, "EXPENSE"), pie: slices(byCategory(mine.filter((r) => r.type === type))) };
    });
  const shareOf = (p: (typeof people)[number]) => (income ? p.inc : p.exp);

  const foreign = new Map<string, { inc: bigint; exp: bigint }>();
  foreignTx.forEach((x) => { const e = foreign.get(x.account.currency) ?? { inc: 0n, exp: 0n }; if (x.type === "INCOME") e.inc += x.amount; else e.exp += x.amount; foreign.set(x.account.currency, e); });

  const members_ = sp.vista === "miembros";
  const base = { ...(mes !== current ? { mes } : {}), ...(income ? { tipo: "ingresos" } : {}), ...(quien ? { quien } : {}), ...(cat ? { cat } : {}), ...(members_ ? { vista: "miembros" } : {}) };
  const q = (p: Record<string, string>) => "/resumen?" + new URLSearchParams({ ...base, ...p }).toString();
  const word = income ? "ingresos" : "gastos";
  const filtered = !!(quien || cat);

  const verb = income ? "ingresado" : "gastado";
  const { vista: _v, ...noTab } = base as Record<string, string>;
  void _v;
  const tabHref = (mem: boolean) => "/resumen?" + new URLSearchParams({ ...noTab, ...(mem ? { vista: "miembros" } : {}) }).toString();
  const top = cats[0];
  const topPct = top && total > 0n ? Number((top.cents * 100n) / total) : 0;
  const leader = people.length > 1 && total > 0n ? [...people].sort((x, y) => (shareOf(y) > shareOf(x) ? 1 : -1))[0] : null;
  const card = "h-40"; // alto fijo de cada mini-card: 2 filas entran sin scrollear

  // Detalles grandes (los mismos gráficos de antes, en el menú de cada mini-card).
  const detailCategories = cats.length === 0 ? <Empty icon="pie">No hay {word} en {monthLabel(mes)}{filtered ? " con esos filtros" : ""}.</Empty> : (
    <>
      <CategoryDonut pie={cats} height="h-56" centerLabel={income ? "Total ingresado" : "Total gastado"} empty="" />
      {diff !== null && <p className={`mt-3 rounded-full px-4 py-2 text-center text-sm font-medium ${better ? "bg-pos/10 text-pos" : "bg-neg/10 text-neg"}`}>{income ? "Ingresaron" : "Gastaron"} {Math.abs(diff)}% {diff <= 0 ? "menos" : "más"} que en {monthLabel(prev, false).toLowerCase()}</p>}
      <ul className="mt-3 divide-y divide-line">
        {cats.map((c) => {
          const pct = total > 0n ? Number((c.cents * 100n) / total) : 0;
          const v = categoryVisual(c.name, type);
          return (
            <li key={c.name} className="py-3">
              <div className="flex items-center gap-3"><IconTile icon={v.icon} tone={v.tone} size="sm" /><span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span><span className="text-right"><b className="block tabular-nums"><Amt>{fmt(c.cents)}</Amt></b><span className="text-xs text-muted">{pct}%</span></span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.color }} /></div>
            </li>
          );
        })}
      </ul>
    </>
  );
  const detailMembers = (
    <>
      {people.length > 1 && total > 0n && (
        <div className="flex h-3 overflow-hidden rounded-full bg-bg" aria-hidden="true">{people.map((p, i) => <div key={p.id} style={{ width: `${Number((shareOf(p) * 1000n) / total) / 10}%`, background: COLORS[i % COLORS.length] }} />)}</div>
      )}
      <ul className="mt-3 space-y-2">
        {people.map((p, i) => (
          <li key={p.id} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="text-muted">{total > 0n ? Number((shareOf(p) * 100n) / total) : 0}%</span>
            <b className="w-28 text-right tabular-nums"><Amt>{fmt(shareOf(p))}</Amt></b>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">Abrí la pestaña <Link href={q({ vista: "miembros" })} className="font-semibold text-primary">Miembros</Link> para ver las categorías de cada uno.</p>
    </>
  );
  const maxCmp = prevTotal > total ? prevTotal : total;
  const bar = (v: bigint) => (maxCmp > 0n ? Number((v * 100n) / maxCmp) : 0);

  return (
    <div className="space-y-2.5">
      <PageHeader title="Resumen mensual" subtitle={m.household.name} right={
        <div className="flex items-center gap-1 rounded-xl border border-line/50 bg-surface px-1 py-0.5">
          <Link href={q({ mes: prev })} aria-label="Mes anterior" className="rounded-lg p-1 text-muted hover:text-white active:scale-95"><Icon name="chevronLeft" className="h-4 w-4" /></Link>
          <span className="min-w-[6.5rem] text-center text-xs font-semibold">{monthLabel(mes)}</span>
          {mes < current ? <Link href={q({ mes: shift(mes, 1) })} aria-label="Mes siguiente" className="rounded-lg p-1 text-muted hover:text-white active:scale-95"><Icon name="chevronRight" className="h-4 w-4" /></Link> : <span className="w-6" />}
        </div>
      } />

      {/* Una fila: gastos/ingresos + pestañas General/Miembros. */}
      <div className="grid grid-cols-2 gap-2">
        <SegmentedControl label="Tipo" value={income ? "ingresos" : "gastos"} items={[{ value: "gastos", label: "Gastos", href: q({ tipo: "gastos" }) }, { value: "ingresos", label: "Ingresos", href: q({ tipo: "ingresos" }) }]} />
        <SegmentedControl label="Vista" value={members_ ? "miembros" : "general"} items={[{ value: "general", label: "General", href: tabHref(false) }, { value: "miembros", label: "Miembros", href: tabHref(true) }]} />
      </div>

      <form method="get" action="/resumen" className="grid grid-cols-2 gap-2" aria-label="Filtros del resumen">
        {mes !== current && <input type="hidden" name="mes" value={mes} />}
        {income && <input type="hidden" name="tipo" value="ingresos" />}
        {members_ && <input type="hidden" name="vista" value="miembros" />}
        <AutoSubmitSelect name="quien" defaultValue={quien ?? ""} aria-label="Miembro" className="input !rounded-lg !py-1 text-xs">
          <option value="">Todos los miembros</option>
          {[...members.filter((x) => x.id === m.id), ...members.filter((x) => x.id !== m.id)].map((p) => <option key={p.id} value={p.id}>{p.id === m.id ? `${p.name} (yo)` : p.name}</option>)}
        </AutoSubmitSelect>
        <AutoSubmitSelect name="cat" defaultValue={cat ?? ""} aria-label="Categoría" className="input !rounded-lg !py-1 text-xs">
          <option value="">Todas las categorías</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </AutoSubmitSelect>
        <noscript><button className="btn col-span-2">Aplicar filtros</button></noscript>
      </form>

      {!members_ ? (
        <div className="grid grid-cols-2 gap-2">
          <div className={card}>
            <ChartCard title={`${monthLabel(mes, false).slice(0, 3)} · Ing vs Gas`} value={<Amt>{fmt(total)}</Amt>} sub={`${verb} · 6 meses`} detailTitle="Ingresos y gastos · 6 meses" mini={<MiniBars bars={bars} />}>
              <MonthlyBars bars={bars} />
              <dl className="mt-4 space-y-2 border-t border-line/30 pt-3 text-sm">
                <div className="flex justify-between"><dt className="text-muted">{income ? "Ingresos" : "Gastos"} {monthLabel(prev)}</dt><dd className="font-bold tabular-nums"><Amt>{fmt(prevTotal)}</Amt></dd></div>
                <div className="flex justify-between"><dt className="text-muted">{income ? "Ingresos" : "Gastos"} {monthLabel(mes)}</dt><dd className="font-bold tabular-nums"><Amt>{fmt(total)}</Amt></dd></div>
              </dl>
              {diff !== null && <p className={`mt-3 rounded-full px-4 py-2 text-center text-sm font-medium ${better ? "bg-pos/10 text-pos" : "bg-neg/10 text-neg"}`}>{income ? "Ingresaron" : "Gastaron"} {Math.abs(diff)}% {diff <= 0 ? "menos" : "más"} que en {monthLabel(prev, false).toLowerCase()}</p>}
            </ChartCard>
          </div>
          <div className={card}>
            <ChartCard title={`${income ? "Ingresos" : "Gastos"} por categoría`} value={top ? top.name : "—"} sub={top ? `${topPct}% del total` : `Sin ${word}`} detailTitle={`${income ? "Ingresos" : "Gastos"} por categoría · ${monthLabel(mes)}`} mini={<MiniDonut pie={cats} />}>
              {detailCategories}
            </ChartCard>
          </div>
          <div className={card}>
            <ChartCard title="Por miembro" value={leader ? leader.name : people[0]?.name ?? "—"} sub={leader ? `${Number((shareOf(leader) * 100n) / total)}% de lo ${verb}` : <Amt>{fmt(people[0] ? shareOf(people[0]) : 0n)}</Amt>} detailTitle={`${income ? "Ingresos" : "Gastos"} por miembro`}
              mini={
                <span className="flex h-full flex-col justify-end gap-1.5">
                  {people.slice(0, 3).map((p, i) => {
                    const pct = total > 0n ? Number((shareOf(p) * 100n) / total) : 0;
                    return <span key={p.id} className="block"><span className="flex justify-between text-[10px] text-muted"><span className="truncate">{p.name}</span><span>{pct}%</span></span><span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-bg"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} /></span></span>;
                  })}
                </span>
              }>
              {detailMembers}
            </ChartCard>
          </div>
          <div className={card}>
            <ChartCard title="Evolución del saldo" value={<Amt>{fmt(evoLast)}</Amt>} sub={<span className={evoDiff >= 0n ? "text-pos" : "text-neg"}>{evoDiff >= 0n ? "+" : "-"}<Amt>{fmt(evoDiff >= 0n ? evoDiff : -evoDiff)}</Amt> en 6 meses</span>} detailTitle="Evolución del saldo · 6 meses" mini={<BalanceArea points={evoPoints} mini />}>
              <BalanceArea points={evoPoints} />
              <ul className="mt-3 divide-y divide-line/30 text-sm">
                {[...evo].reverse().map((e) => <li key={e.mes} className="flex justify-between py-2"><span className="text-muted">Fin de {e.mes}</span><b className="tabular-nums"><Amt>{fmt(e.cents)}</Amt></b></li>)}
              </ul>
              <p className="mt-3 text-xs text-sub">Saldo de las cuentas en pesos (sin ahorro apartado). Se calcula con el saldo de hoy menos los ingresos y gastos posteriores a cada fin de mes.</p>
            </ChartCard>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {people.slice(0, 4).map((p) => (
            <div key={p.id} className={card}>
              <ChartCard title={p.me ? `${p.name} (yo)` : p.name} value={<Amt>{fmt(income ? p.inc : p.exp)}</Amt>} sub={income ? "ingresado" : "gastado"} detailTitle={`${income ? "Ingresos" : "Gastos"} de ${p.name}`} mini={<MiniDonut pie={p.pie} />}>
                <dl className="mb-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-bg px-3.5 py-2.5"><dt className="text-xs text-muted">Ingresos del mes</dt><dd className="font-bold text-pos tabular-nums"><Amt>{fmt(p.inc)}</Amt></dd></div>
                  <div className="rounded-2xl bg-bg px-3.5 py-2.5"><dt className="text-xs text-muted">Gastos del mes</dt><dd className="font-bold text-neg tabular-nums"><Amt>{fmt(p.exp)}</Amt></dd></div>
                </dl>
                <CategoryDonut pie={p.pie} height="h-48" centerLabel={income ? "Total ingresado" : "Total gastado"} empty={p.me ? `No registraste ${word} en ${monthLabel(mes, false).toLowerCase()}.` : `${p.name} no registró ${word} en ${monthLabel(mes, false).toLowerCase()}.`} />
              </ChartCard>
            </div>
          ))}
        </div>
      )}

      <p className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted">
        <span className="min-w-0 truncate">{filtered ? <>Filtrado. <Link href={"/resumen?" + new URLSearchParams({ ...(mes !== current ? { mes } : {}), ...(income ? { tipo: "ingresos" } : {}), ...(members_ ? { vista: "miembros" } : {}) })} className="font-semibold text-primary">Quitar filtros</Link></> : <>Sin transferencias ni ahorro.{foreign.size > 0 && <> Otras monedas: {[...foreign].map(([c, v], i) => <span key={c}>{i > 0 && " · "}{currencyName(c)} +<Amt c={c}>{money(v.inc, c)}</Amt> / -<Amt c={c}>{money(v.exp, c)}</Amt></span>)}</>}</>}</span>
        <Link href="/hogar/proyeccion" className="shrink-0 font-semibold text-primary">Proyección ›</Link>
      </p>
    </div>
  );
}
