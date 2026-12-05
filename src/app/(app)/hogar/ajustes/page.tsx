import { listMemberships, requireMember, roleLabel } from "@/lib/session";
import { logout } from "@/lib/household-actions";
import HouseholdSwitcher from "@/components/HouseholdSwitcher";
import CopyButton from "@/components/CopyButton";
import Link from "next/link";
import { Avatar, Icon, IconTile, PageHeader, SectionHeader } from "@/components/ui";

/** Ajustes: más herramientas del hogar, cambiar de hogar, código de invitación y tu cuenta. */
const MORE = [
  { href: "/ahorro", label: "Ahorro", sub: "Sobres y apartados", icon: "piggy", tone: "green" },
  { href: "/hogar/objetivo", label: "Objetivo de gastos", sub: "Límite del mes", icon: "target", tone: "orange" },
  { href: "/hogar/division", label: "División de gastos", sub: "Quién debe a quién", icon: "split", tone: "blue" },
  { href: "/categorias", label: "Categorías", sub: "Para clasificar", icon: "tag", tone: "pink" },
] as const;
export default async function Ajustes() {
  const m = await requireMember();
  const all = await listMemberships(m.userId);
  return (
    <div>
      <PageHeader back={{ href: "/hogar", label: "Volver" }} title="Ajustes" subtitle={m.household.name} />

      <SectionHeader title="Más herramientas" />
      <ul className="card divide-y divide-line/30 !p-0">
        {MORE.map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="flex items-center gap-3 px-4 py-3 transition active:scale-95">
              <IconTile icon={x.icon} tone={x.tone} size="sm" />
              <span className="min-w-0 flex-1 leading-tight"><b className="block text-sm font-semibold">{x.label}</b><span className="text-xs text-sub">{x.sub}</span></span>
              <Icon name="chevronRight" className="h-4 w-4 text-sub" />
            </Link>
          </li>
        ))}
      </ul>

      <section id="hogares" className="scroll-mt-6">
        <SectionHeader title="Tus hogares" />
        <div className="card p-3"><HouseholdSwitcher currentId={m.householdId} all={all} /></div>
      </section>

      <section id="invitar" className="scroll-mt-6">
        <SectionHeader title="Código de invitación" />
        <div className="card">
          <p className="text-xs text-muted">Compartilo para sumar a otra persona a {m.household.name}</p>
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-primary/10 p-3">
            <code className="min-w-0 flex-1 select-all truncate font-mono text-sm font-semibold text-primary">{m.household.inviteCode}</code>
            <CopyButton text={m.household.inviteCode} />
          </div>
        </div>
      </section>

      <SectionHeader title="Cuenta" />
      <div className="card flex items-center gap-3.5">
        <Avatar name={m.name || m.email} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{m.name || m.email}</p>
          <p className="truncate text-xs text-muted">{m.email}</p>
          <p className="text-xs text-muted">{roleLabel(m.role)} en {m.household.name}</p>
        </div>
      </div>
      <form action={logout} className="mt-3">
        <button className="card flex w-full items-center gap-3 font-semibold text-neg hover:bg-neg/10"><Icon name="logout" className="h-5 w-5" />Cerrar sesión</button>
      </form>
    </div>
  );
}
