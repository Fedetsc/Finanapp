import { requireMember } from "@/lib/session";
import { fdate, fmt, toCents } from "@/lib/util";
import { projectionData, planBuilder } from "@/lib/projection";
import { check, verdict } from "@/lib/projection-math";
import Amt from "@/components/Amt";
import { PageHeader } from "@/components/ui";

type Search = { que?: string; monto?: string; cuotas?: string; otras?: string; tarjeta?: string };
const MON = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** Gráfico de 6 meses: ingreso promedio vs. gastos comprometidos + la compra. Punto rojo donde ya no alcanza. */
function Chart({ income, spend, labels }: { income: bigint; spend: bigint[]; labels: string[] }) {
  const W = 320, Hh = 130, P = 10;
  const vals = [income, ...spend].map((v) => Number(v) / 100);
  const max = Math.max(1, ...vals) * 1.1;
  const x = (i: number) => P + (i * (W - 2 * P)) / (spend.length - 1);
  const y = (v: number) => Hh - P - (v / max) * (Hh - 2 * P);
  const inc = Number(income) / 100;
  const pts = spend.map((v, i) => `${x(i)},${y(Number(v) / 100)}`).join(" ");
  const cross = spend.findIndex((v) => v > income);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${Hh + 16}`} className="w-full" role="img" aria-label="Ingreso promedio contra gastos de los próximos 6 meses">
        <line x1={P} x2={W - P} y1={y(inc)} y2={y(inc)} stroke="rgb(var(--pos))" strokeWidth="2.5" strokeDasharray="5 4" />
        <polyline points={pts} fill="none" stroke="rgb(var(--neg))" strokeWidth="2.5" strokeLinejoin="round" />
        {spend.map((v, i) => <circle key={i} cx={x(i)} cy={y(Number(v) / 100)} r={i === cross ? 5.5 : 3} fill={i === cross ? "rgb(var(--neg))" : "rgb(var(--surface))"} stroke="rgb(var(--neg))" strokeWidth="2" />)}
        {labels.map((l, i) => <text key={i} x={x(i)} y={Hh + 12} textAnchor="middle" fontSize="10" fill="rgb(var(--muted))">{l}</text>)}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-muted">
        <span><span className="text-pos">- -</span> Ingreso promedio</span><span><span className="text-neg">—</span> Gastos + nueva compra</span>{cross >= 0 && <span className="font-semibold text-neg">● No alcanza desde {labels[cross]}</span>}
      </figcaption>
    </figure>
  );
}

/** Herramienta "¿Puedo comprarlo?": compara la compra (en cuotas o no) con el ingreso promedio y lo ya comprometido. */
export default async function Proyeccion({ searchParams: sp }: { searchParams: Search }) {
  const m = await requireMember();
  const d = await projectionData(m.householdId);
  const cuotasSel = sp.cuotas === "otro" ? "otro" : ["1", "3", "6", "12"].includes(sp.cuotas ?? "") ? sp.cuotas! : "1";
  const n = cuotasSel === "otro" ? Math.min(36, Math.max(1, Math.floor(Number(sp.otras) || 1))) : Number(cuotasSel);
  const card = d.cards.find((c) => c.id === sp.tarjeta) ?? null;
  let total: bigint | null = null;
  let error = "";
  if (sp.monto) { try { total = toCents(sp.monto.replace("$", "")); if (total <= 0n) throw new Error(); } catch { error = "Escribí el monto, por ejemplo 600.000"; total = null; } }
  const que = (sp.que ?? "").trim().slice(0, 60) || "la compra";

  const label = (i: number) => { const t = new Date(Date.UTC(d.T.getUTCFullYear(), d.T.getUTCMonth() + i, 1)); return `${MON[t.getUTCMonth()]}${t.getUTCMonth() === 0 ? ` ${String(t.getUTCFullYear()).slice(2)}` : ""}`; };
  const monthYear = (i: number) => { const t = new Date(Date.UTC(d.T.getUTCFullYear(), d.T.getUTCMonth() + i, 1)); return `${String(t.getUTCMonth() + 1).padStart(2, "0")}/${t.getUTCFullYear()}`; };

  let result: React.ReactNode = null;
  if (total) {
    const build = planBuilder(d.T, total, card);
    const plan = build(card ? n : 1, 0);
    const v = verdict(d.income, d.base, plan, build);
    const spend = d.base.slice(0, 6).map((b, i) => b + plan.load[i]);
    const per = plan.load.find((x) => x > 0n) ?? 0n;
    // Qué compra en cuotas termina antes de que alcance (para el consejo de esperar).
    const freed = (k: number) => [...d.ends].filter((e) => e.idx < k).pop();
    const tip = v.kind === "no" && v.wait ? (() => { const e = freed(v.wait.start); const plan = <><b>{v.wait.n} {v.wait.n === 1 ? "pago" : "cuotas"}</b> de <Amt>{fmt(v.wait.per)}</Amt></>; return e
      ? <>Cuando termines de pagar <b>{e.name}</b> en <b>{monthYear(e.idx)}</b> liberás <Amt>{fmt(e.monthly)}</Amt> por mes y ahí sí podés: desde {monthYear(v.wait.start)} en {plan}.</>
      : <>Si esperás a <b>{monthYear(v.wait.start)}</b> podés comprarlo en {plan} sin pasarte.</>; })() : null;
    const box = v.kind === "yes" ? "border-pos/30 bg-pos/10 text-pos" : v.kind === "better" ? "border-warn/30 bg-warn/10 text-warn" : "border-neg/30 bg-neg/10 text-neg";
    result = (
      <section className="space-y-3">
        <div className={`rounded-[20px] border px-5 py-4 ${box}`}>
          {v.kind === "yes" && <p className="text-xl font-bold leading-snug">✅ Sí, podés. Te queda <Amt>{fmt(v.left)}</Amt> al mes después de pagarlo.</p>}
          {v.kind === "better" && (
            <>
              <p className="text-xl font-bold leading-snug">⚠️ Sí, pero mejor en {v.options[v.options.length - 1].n} cuotas.</p>
              <p className="mt-1 text-sm">{v.options.map((o, i) => <span key={o.n}>{i > 0 && " "}Si lo comprás en {o.n} cuotas, te queda <b><Amt>{fmt(o.left)}</Amt></b>.</span>)}</p>
            </>
          )}
          {v.kind === "no" && (
            <>
              <p className="text-xl font-bold leading-snug">❌ No conviene ahora. Te pasarías por <Amt>{fmt(v.over)}</Amt>.</p>
              {tip ? <p className="mt-1.5 text-sm text-white/90">{tip}</p> : <p className="mt-1 text-sm">Ni esperando 12 meses alcanza con estos ingresos y gastos.</p>}
            </>
          )}
        </div>
        <div className="space-y-2 rounded-[20px] border border-line/30 bg-surface p-5 shadow-card">
          <p className="text-sm"><b>{que}</b>: <Amt>{fmt(total)}</Amt> {card ? <>en {plan.n} {plan.n === 1 ? "pago" : "cuotas"} de <Amt>{fmt(per)}</Amt> con {card.name} {card.bank}</> : "con efectivo / débito este mes"}.</p>
          {card && plan.first && <p className="text-xs text-muted">Primera cuota impacta en cierre <b>{fdate(plan.first.closing)}</b> (vence {fdate(plan.first.due)}).</p>}
          <Chart income={d.income} spend={spend} labels={Array.from({ length: 6 }, (_, i) => label(i))} />
          {v.kind !== "no" && d.ends.length > 0 && (() => { const e = d.ends[0]; const later = check(d.income, d.base, build(card ? n : 1, e.idx + 1).load); return <p className="text-xs text-muted">Cuando termines de pagar <b>{e.name}</b> ({monthYear(e.idx)}) se liberan <Amt>{fmt(e.monthly)}</Amt> por mes{later.ok ? <>: comprándolo después te quedaría <Amt>{fmt(later.worst)}</Amt> al mes.</> : "."}</p>; })()}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader back={{ href: "/hogar", label: "Volver" }} title="Proyección de gasto" subtitle="Análisis · ¿Puedo hacer esta compra?" />

      <form method="get" className="grid grid-cols-2 gap-3 rounded-[20px] border border-line/30 bg-surface p-5 shadow-card">
        <input name="que" defaultValue={sp.que} maxLength={60} placeholder="¿Qué querés comprar? (ej. Heladera)" aria-label="Qué querés comprar" className="input col-span-2 !py-2" />
        <input name="monto" required defaultValue={sp.monto} inputMode="decimal" placeholder="Monto total (ej. 600.000)" aria-label="Monto total" className="input col-span-2 !py-2" />
        <label className="text-[10px] font-semibold uppercase tracking-wider text-sub">¿En cuántas cuotas?
          <select name="cuotas" defaultValue={cuotasSel} className="input mt-0.5 !py-2">{["1", "3", "6", "12"].map((c) => <option key={c} value={c}>{c === "1" ? "1 pago" : `${c} cuotas`}</option>)}<option value="otro">Otro</option></select>
        </label>
        <label className="text-[10px] font-semibold uppercase tracking-wider text-sub">¿Con qué tarjeta?
          <select name="tarjeta" defaultValue={card?.id ?? "debito"} className="input mt-0.5 !py-2">
            <option value="debito">Efectivo / Débito</option>
            {d.cards.map((c) => <option key={c.id} value={c.id}>{c.name} {c.bank} · {c.owner.name}</option>)}
          </select>
        </label>
        {cuotasSel === "otro" && <input name="otras" defaultValue={sp.otras} inputMode="numeric" placeholder="Cantidad de cuotas" aria-label="Cantidad de cuotas" className="input col-span-2 !py-2" />}
        <button className="btn col-span-2 w-full">Calcular si puedo</button>
        <p className="col-span-2 text-[11px] text-muted">
          Ingreso promedio (3 meses): <b className="text-text"><Amt>{fmt(d.income)}</Amt></b> · Gasto variable ≈ <Amt>{fmt(d.variable / BigInt(30))}</Amt> por día · Comprometido este mes: <Amt>{fmt(d.base[0])}</Amt>
        </p>
      </form>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-2.5 text-sm font-medium text-neg">{error}</p>}
      {result}
    </div>
  );
}
