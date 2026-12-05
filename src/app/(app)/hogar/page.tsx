import Link from "next/link";
import ThemeToggle from "@/components/Theme";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { accountBalances } from "@/lib/balances";
import { fmt, todayAR } from "@/lib/util";
import { nextStatementTotal } from "@/lib/cards";
import { Icon, IconTile } from "@/components/ui";
import Amt from "@/components/Amt";

type Tone = "blue" | "green" | "violet" | "orange" | "pink" | "gray";
type Cell = { href: string; label: string; icon: string; tone: Tone; sub?: React.ReactNode };

/**
 * Hub del hogar en cuadrícula (estilo app de banco): entra entera sin scrollear.
 * Arriba, una franja de una línea con los miembros; cambiar de hogar, invitar y la cuenta están en Ajustes.
 */
export default async function HogarHub() {
  const m = await requireMember();
  const hid = m.householdId;
  const [members, myAccounts, balances, subs, fixed, vaults, nextCards, all] = await Promise.all([
    db.member.findMany({ where: { householdId: hid }, orderBy: { createdAt: "asc" }, select: { name: true } }),
    db.account.findMany({ where: { householdId: hid, ownerMemberId: m.id, currency: "ARS" }, select: { id: true } }),
    accountBalances(hid),
    db.subscription.count({ where: { householdId: hid, isActive: true } }),
    db.fixedExpense.count({ where: { householdId: hid, isActive: true } }),
    db.$queryRaw<{ total: bigint | null }[]>`SELECT COALESCE(SUM("currentAmount"), 0)::bigint AS total FROM "SavingsVault" WHERE "householdId" = ${hid}`,
    nextStatementTotal(hid),
    db.member.count({ where: { userId: m.userId } }),
  ]);
  const mine = myAccounts.reduce((s, a) => s + (balances.get(a.id) ?? 0n), 0n);
  const names = members.map((x) => x.name);
  const who = names.length <= 2 ? names.join(" y ") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
  const [y, mo] = todayAR().split("-");
  const month = new Date(Date.UTC(Number(y), Number(mo) - 1, 1)).toLocaleDateString("es-AR", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "").replace(" de ", " ");

  const cells: Cell[] = [
    { href: "/cuentas", label: "Cuentas", icon: "bank", tone: "blue", sub: <>Mías <Amt>{fmt(mine)}</Amt></> },
    { href: "/tarjetas", label: "Tarjetas", icon: "card", tone: "violet", sub: nextCards > 0n ? <>Próx. cierre <Amt>{fmt(nextCards)}</Amt></> : "Sin vencimientos" },
    { href: "/suscripciones", label: "Suscripciones", icon: "repeat", tone: "orange", sub: `${subs} ${subs === 1 ? "activa" : "activas"}` },
    { href: "/gastos-fijos", label: "Gastos fijos", icon: "receipt", tone: "orange", sub: `${fixed} ${fixed === 1 ? "activo" : "activos"}` },
    { href: "/ahorro", label: "Ahorro", icon: "piggy", tone: "green", sub: <>Apartado <Amt>{fmt(vaults[0]?.total ?? 0n)}</Amt></> },
    { href: "/hogar/proyeccion", label: "Proyección", icon: "trend", tone: "green", sub: "¿Puedo comprarlo?" },
    { href: "/resumen", label: "Resumen", icon: "pie", tone: "blue", sub: "Gráficos del mes" },
    { href: "/hogar/objetivo", label: "Objetivo", icon: "target", tone: "green", sub: "Límite de gastos" },
    { href: "/hogar/division", label: "División", icon: "split", tone: "violet", sub: "Quién debe a quién" },
    { href: "/categorias", label: "Categorías", icon: "tag", tone: "pink", sub: "Para clasificar" },
    { href: "/hogar/ajustes#invitar", label: "Invitar", icon: "users", tone: "pink", sub: "Código de invitación" },
    { href: "/hogar/ajustes", label: "Ajustes", icon: "key", tone: "gray", sub: all > 1 ? "Hogares, cuenta, salir" : "Cuenta, salir" },
  ];

  return (
    <div className="space-y-3">
      {/* Franja de una línea: quiénes son, cuántos y el mes. */}
      <div className="flex items-center gap-2 rounded-2xl bg-primary px-3 py-2 text-white shadow-soft">
        <Icon name="users" className="h-4 w-4 shrink-0 text-mint" />
        <p className="min-w-0 flex-1 truncate text-sm"><b>{who}</b><span className="text-white/70"> · {names.length} {names.length === 1 ? "miembro" : "miembros"} · {month}</span></p>
        <Link href="/hogar/ajustes" aria-label="Ajustes y cambiar de hogar" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="key" className="h-4 w-4" /></Link>
        <span className="[&>button]:!h-8 [&>button]:!w-8"><ThemeToggle tone="light" /></span>
      </div>

      <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {cells.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="card flex h-full flex-col gap-1.5 !p-3 transition hover:ring-2 hover:ring-line active:scale-[.98]">
              <IconTile icon={c.icon} tone={c.tone} size="sm" />
              <span className="text-sm font-bold leading-tight">{c.label}</span>
              {c.sub && <span className="truncate text-[11px] leading-tight text-muted">{c.sub}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
