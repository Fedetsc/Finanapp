// Inicio (diseño UX Pilot, uxpilot-reference/inicio). Sin consultas: la página le pasa los datos ya calculados.
// Entra entero en 390x844 sin scroll vertical:
//   1. Header de 1 línea: mes/año · ojito · avatar.
//   2. Tarjeta principal deslizable (Mi plata | Tarjetas), misma altura, sin scroll interno.
//   3. Ingresos | Gastos + barra de % gastado.
//   4. UNA tarjeta "Qué tengo que pagar" [Este mes | Próximo mes] + badges de suscripciones y gastos fijos.
//   5. Accesos: Proyección de gasto y Calendario.
// Cada dato aparece una sola vez (US$ MEP, fijos, proyección).
import Link from "next/link";
import HideAmountsToggle from "./HideAmounts";
import { Avatar, HeroCard, Icon, IconTile } from "./ui";
import { ProgressBar } from "./ds";
import Amt, { MASK } from "./Amt";
import GoalBar from "./GoalBar";
import GoalAlerts, { type GoalAlert } from "./GoalAlerts";
import { type QuickItem, type QuickResult } from "./QuickPaySheet";
import HeroSwiper from "./HeroSwiper";
import CardsSlide, { type CardsData } from "./CardsSlide";
import PayCard, { type CheckItem, type ForecastData } from "./PayCard";
import { payFixedQuick } from "@/lib/fixed-actions";
import NoPageScroll from "./NoPageScroll";
import QuickAdd from "./QuickAdd";
import { quickAdd } from "@/lib/quick-actions";
import { fmt } from "@/lib/util";
import { paySubscriptionQuick } from "@/lib/subscription-actions";
import type { GoalView } from "@/lib/goals";

type Person = { id: string; name: string; ars: bigint };
type Opt = { id: string; name: string };
export type HomeData = {
  me: string;
  inc: bigint; exp: bigint;
  quick: { categories: Opt[]; top: { INCOME: Opt[]; EXPENSE: Opt[] }; lastAccount: { INCOME: string | null; EXPENSE: string | null } };
  alerts: GoalAlert[]; monthNum: string; foreignTotals: [string, bigint][]; total: bigint; balance: bigint; disponible: bigint; ahorrado: bigint;
  people: Person[]; goal: GoalView | undefined; goalWho: string;
  checklist: { monthLabel: string; items: CheckItem[] };
  quickSubs: QuickItem[]; defaultFixedAccount: string; forecast: ForecastData; cards: CardsData; ownAccounts: { id: string; name: string; currency: string }[]; defaultPayAccount: string;
  shortSymbol: (c: string) => string; shortMoney: (v: bigint, c: string) => string;
};

type PayAction = (fd: FormData) => Promise<QuickResult>;
export default function HomeView({ v, payAction = paySubscriptionQuick, payFixedAction = payFixedQuick }: { v: HomeData; payAction?: PayAction; payFixedAction?: PayAction }) {
  const { me, checklist, defaultFixedAccount, forecast, cards, inc, exp, quick, alerts, monthNum, foreignTotals, total, balance, disponible, ahorrado, people, goal, goalWho, quickSubs, ownAccounts, defaultPayAccount, shortSymbol, shortMoney } = v;
  // % gastado de lo que entró este mes. Sin ingresos y con gastos: 100%.
  const pct = inc > 0n ? Number((exp * 100n) / inc) : exp > 0n ? 100 : 0;
  const spendText = inc === 0n
    ? (exp > 0n ? "Sin ingresos este mes" : "Sin ingresos ni gastos este mes")
    : pct > 100 ? `Te pasaste ${pct - 100}% de lo que ingresaste` : `Gastaste ${pct}% de lo que ingresaste`;

  const plata = (
    <HeroCard key="plata" className="!pb-5 !pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{foreignTotals.length ? "Total ARS" : "Saldo total"}</p>
          <p className="mt-0.5 truncate text-[32px] font-bold leading-none tracking-tight tabular-nums min-[380px]:text-4xl"><Amt>{fmt(total)}</Amt></p>
        </div>
        <IconTile icon="wallet" tone="blue" size="sm" />
      </div>
      <span className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${balance >= 0n ? "bg-pos/10 text-pos" : "bg-neg/10 text-neg"}`}>
        <Icon name="trend" className="h-3 w-3" />{balance >= 0n ? "+ " : "- "}<Amt>{fmt(balance >= 0n ? balance : -balance)}</Amt> este mes
      </span>
      <dl className="mt-2.5 grid grid-cols-2">
        <div className="min-w-0 pr-3"><dt className="text-[10px] font-medium uppercase tracking-wider text-sub">Disponible</dt><dd className="truncate text-sm font-bold tabular-nums">{<Amt>{fmt(disponible)}</Amt>}</dd></div>
        <div className="min-w-0 border-l border-line/50 pl-3"><dt className="text-[10px] font-medium uppercase tracking-wider text-sub">Ahorrado</dt><dd className="truncate text-sm font-bold tabular-nums"><Amt>{fmt(ahorrado)}</Amt></dd></div>
      </dl>
      <div className="mt-2.5 border-t border-line/30 pt-2">
        <p className="text-[10px] font-medium uppercase tracking-wider text-sub">En las cuentas de cada uno</p>
        <ul className="mt-0.5">
          {people.map((p) => (
            <li key={p.id}>
              <Link href={`/cuentas?ver=${p.id}&desde=inicio`} aria-label={`Ver las cuentas de ${p.name}`} className="flex items-center gap-2 py-0.5 text-xs transition active:scale-95">
                <span className="min-w-0 flex-1 truncate text-muted">{p.name}</span>
                <b className="tabular-nums"><Amt>{fmt(p.ars)}</Amt></b>
                <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0 text-sub" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {/* Una sola línea: objetivo (o "Definir objetivo") + saldo en otras monedas, UNA vez. */}
      <div className="mt-1 flex items-center justify-between gap-3 text-xs">
        {goal ? (
          <Link href="/hogar/objetivo" className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 text-muted">{goalWho}</span>
            <span className="min-w-0 flex-1"><GoalBar pct={goal.pct} level={goal.level} size="sm" label={`Objetivo de gastos (${goalWho})`} /></span>
            <span className={`shrink-0 font-semibold tabular-nums ${goal.level === "over" ? "text-neg" : goal.level === "warn" ? "text-warn" : "text-muted"}`}>{goal.pct}%</span>
          </Link>
        ) : (
          <Link href="/hogar/objetivo" className="inline-flex items-center gap-1 font-semibold text-primary active:scale-95"><Icon name="target" className="h-3.5 w-3.5" />Definir objetivo</Link>
        )}
        {foreignTotals.length > 0 && (
          <span className="shrink-0 font-semibold text-muted tabular-nums">
            {foreignTotals.map(([c, val], k) => <span key={c}>{k > 0 && " · "}<Amt c={c} mask={`${shortSymbol(c)} ${MASK}`}>{shortMoney(val, c)}</Amt></span>)}
          </span>
        )}
      </div>
    </HeroCard>
  );

  return (
    <div className="relative -mx-4 -mb-32 -mt-6 flex h-[100dvh] flex-col gap-2.5 overflow-hidden px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:m-0 md:h-auto md:gap-4 md:overflow-visible md:p-0">
      <NoPageScroll />
      {/* Avisos de objetivo: flotan arriba, no empujan el contenido. */}
      <div className="pointer-events-none absolute inset-x-4 top-16 z-20 [&>*]:pointer-events-auto"><GoalAlerts alerts={alerts} /></div>

      {/* 1. Header de una línea */}
      <header className="flex shrink-0 items-center justify-between gap-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="text-lg font-bold tabular-nums">{monthNum}</h1>
        <div className="flex items-center gap-2">
          <HideAmountsToggle />
          <Link href="/hogar/ajustes" aria-label="Tu cuenta y ajustes"><Avatar name={me} /></Link>
        </div>
      </header>

      {/* 2. Mi plata | Tarjetas */}
      <HeroSwiper labels={["Mi plata", "Tarjetas de crédito"]} slides={[plata, <CardsSlide key="tarjetas" data={cards} />]} />

      {/* 3. Ingresos | Gastos del mes (solo ARS, sin transferencias). Tocar = carga rápida. */}
      <div className="shrink-0">
        <QuickAdd compact action={quickAdd} accounts={ownAccounts} categories={quick.categories} lastAccount={quick.lastAccount} top={quick.top}
          income={<>
            <span className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-sub">Ingresos<Icon name="down" className="h-3.5 w-3.5 text-pos" strokeWidth={2.6} /></span>
            <span className="mt-1 block truncate text-lg font-bold leading-tight tracking-tight tabular-nums"><Amt>{fmt(inc)}</Amt></span>
            <ProgressBar pct={inc > 0n ? 100 : 0} color="bg-pos" className="mt-2" />
          </>}
          expense={<>
            <span className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-sub">Gastos<Icon name="up" className="h-3.5 w-3.5 text-neg" strokeWidth={2.6} /></span>
            <span className="mt-1 block truncate text-lg font-bold leading-tight tracking-tight tabular-nums"><Amt>{fmt(exp)}</Amt></span>
            <ProgressBar pct={pct} color="bg-neg" className="mt-2" label="Porcentaje de los ingresos gastado" />
          </>} />
        <p className={`mt-1 truncate px-1 text-[10px] font-medium leading-tight ${pct > 100 ? "text-neg" : "text-sub"}`}>{spendText}</p>
      </div>

      {/* 4. Qué tengo que pagar */}
      <PayCard monthLabel={checklist.monthLabel} items={checklist.items} forecast={forecast} accounts={ownAccounts} defaultAccountId={defaultFixedAccount} action={payFixedAction}
        subs={quickSubs} defaultSubAccount={defaultPayAccount} paySub={payAction} />

      {/* 5. Accesos (solo botones) */}
      <nav aria-label="Herramientas" className="grid shrink-0 grid-cols-2 gap-3">
        <Link href="/hogar/proyeccion" className="flex items-center gap-2.5 rounded-[20px] border border-line/30 bg-surface px-3 py-2 shadow-card transition active:scale-95">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon name="trend" className="h-5 w-5" /></span>
          <span className="min-w-0 leading-tight"><b className="block text-xs font-semibold">Proyección de gasto</b><span className="block truncate text-[10px] text-sub">¿Puedo comprarlo?</span></span>
        </Link>
        <Link href="/movimientos" className="flex items-center gap-2.5 rounded-[20px] border border-line/30 bg-surface px-3 py-2 shadow-card transition active:scale-95">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warn/10 text-warn"><Icon name="calendar" className="h-5 w-5" /></span>
          <span className="min-w-0 leading-tight"><b className="block truncate text-xs font-semibold">Calendario</b><span className="block truncate text-[10px] text-sub">Ver mes</span></span>
        </Link>
      </nav>
    </div>
  );
}

