"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./ui";
import { HOGAR_ROUTES, NEW_MOVEMENT, isActive } from "./NavLink";

const LEFT = [{ href: "/", label: "Inicio", icon: "home" }, { href: "/movimientos", label: "Movs.", icon: "list" }];
const RIGHT = [{ href: "/resumen", label: "Resumen", icon: "pie" }, { href: "/hogar", label: "Hogar", icon: "users", also: HOGAR_ROUTES }];

/** Barra inferior móvil (UX Pilot): #1E293B al 80% + blur, radio 24 arriba, 4 secciones + FAB "+" de 56px. */
export default function BottomNav() {
  const path = usePathname();
  const item = (i: { href: string; label: string; icon: string; also?: string[] }) => {
    const on = isActive(path, i.href, i.also);
    return (
      <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
        className={`flex flex-1 flex-col items-center gap-1 text-[10px] font-medium transition-colors duration-200 active:scale-95 ${on ? "text-primary" : "text-sub"}`}>
        <Icon name={i.icon} className={`h-6 w-6 ${on ? "nav-pop" : ""}`} strokeWidth={on ? 2.4 : 2} />{i.label}
      </Link>
    );
  };
  const adding = path === NEW_MOVEMENT;
  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] rounded-t-[24px] border-t border-line/30 bg-surface/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
      <div className="relative flex items-center px-6 py-4">
        {LEFT.map(item)}
        <div className="flex w-16 shrink-0 justify-center">
          <Link href={NEW_MOVEMENT} aria-label="Nuevo movimiento" aria-current={adding ? "page" : undefined}
            className="-mt-12 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-fab transition duration-150 ease-out active:scale-95">
            <Icon name="plus" className={`h-7 w-7 ${adding ? "nav-pop rotate-45" : ""}`} strokeWidth={2.6} />
          </Link>
        </div>
        {RIGHT.map(item)}
      </div>
    </nav>
  );
}
