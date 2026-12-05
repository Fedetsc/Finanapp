import Link from "next/link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { accountBalances } from "@/lib/balances";
import { fmt } from "@/lib/util";
import { nextStatementTotal } from "@/lib/cards";
import { AvatarStack, Icon, IconTile } from "@/components/ui";
import Amt from "@/components/Amt";

type Tone = "blue" | "green" | "violet" | "orange" | "pink" | "gray";
type Cell = { href: string; label: string; icon: string; tone: Tone; sub?: React.ReactNode };

/**
 * Hub del hogar (diseño UX Pilot): franja de una línea con los miembros y cuadrícula 2x4 que entra sin scrollear.
 * Ahorro, objetivo, división, categorías, cambiar de hogar y la cuenta están en Ajustes.
 */
export default async function HogarHub() {
  const m = await requireMember();
  const hid = m.householdId;
  const [members, myAccounts, balances, subs, fixed, nextCards, all] = await Promise.all([
    db.member.findMany({ where: { householdId: hid }, orderBy: { createdAt: "asc" }, select: { name: true } }),
    db.account.findMany({ where: { householdId: hid, ownerMemberId: m.id, currency: "ARS" }, select: { id: true } }),
    accountBalances(hid),
    db.subscription.count({ where: { householdId: hid, isActive: true } }),
    db.fixedExpense.count({ where: { householdId: hid, isActive: true } }),
    nextStatementTotal(hid),
    db.member.count({ where: { userId: m.userId } }),
  ]);
  const mine = myAccounts.reduce((s, a) => s + (balances.get(a.id) ?? 0n), 0n);
  const names = members.map((x) => x.name);
  const who = names.length <= 2 ? names.join(" y ") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;

  const cells: Cell[] = [
    { href: "/cuentas", label: "Cuentas", icon: "bank", tone: "blue", sub: <>Mías <Amt>{fmt(mine)}</Amt></> },
    { href: "/tarjetas", label: "Tarjetas", icon: "card", tone: "blue", sub: nextCards > 0n ? <>Próx. cierre <Amt>{fmt(nextCards)}</Amt></> : "Sin vencimientos" },
    { href: "/suscripciones", label: "Suscripciones", icon: "repeat", tone: "pink", sub: `${subs} ${subs === 1 ? "activa" : "activas"}` },
    { href: "/gastos-fijos", label: "Gastos fijos", icon: "receipt", tone: "orange", sub: `${fixed} ${fixed === 1 ? "activo" : "activos"}` },
    { href: "/hogar/proyeccion", label: "Proyección", icon: "trend", tone: "green", sub: "¿Puedo comprarlo?" },
    { href: "/resumen", label: "Resumen", icon: "pie", tone: "blue", sub: "Gráficos del mes" },
    { href: "/hogar/ajustes", label: "Ajustes", icon: "key", tone: "gray", sub: all > 1 ? "Ahorro, objetivo, hogares" : "Ahorro, objetivo, cuenta" },
    { href: "/hogar/ajustes#invitar", label: "Invitar", icon: "users", tone: "green", sub: "Código de invitación" },
  ];

  return (
    <div className="space-y-4">
      {/* Franja de una línea: quiénes son y cuántos. */}
      <div className="flex items-center gap-3 rounded-[20px] border border-line/30 bg-surface px-4 py-3 shadow-card">
        <AvatarStack names={names.slice(0, 3)} size="sm" />
        <p className="min-w-0 flex-1 truncate text-sm"><b className="font-semibold">{who}</b><span className="text-sub"> · {names.length} {names.length === 1 ? "miembro" : "miembros"}</span></p>
        <Link href="/hogar/ajustes" aria-label="Ajustes" className="shrink-0 rounded-lg p-1 text-muted transition hover:text-white active:scale-95"><Icon name="key" className="h-5 w-5" /></Link>
      </div>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cells.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="flex h-full flex-col gap-2 rounded-[20px] border border-line/30 bg-surface p-4 shadow-card transition active:scale-95">
              <IconTile icon={c.icon} tone={c.tone} />
              <span className="mt-1 text-sm font-semibold leading-tight">{c.label}</span>
              {c.sub && <span className="-mt-1 truncate text-[10px] font-medium text-sub">{c.sub}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
