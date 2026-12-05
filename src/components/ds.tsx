// Componentes del sistema de diseño UX Pilot (uxpilot-reference/DESIGN_SYSTEM.md).
// SIN "use client": sirven en Server y Client Components. Los que reciben onClick se usan desde un Client Component.
import Link from "next/link";
import { Icon } from "./ui";

type Div = { className?: string; children: React.ReactNode };

/** Tarjeta: #1E293B, radio 20, sombra 0 4px 20px rgba(0,0,0,.25). size "lg" = padding 20, "sm" = 16. */
export function AppCard({ className = "", children, size = "lg", as: As = "div" }: Div & { size?: "lg" | "sm" | "none"; as?: "div" | "section" | "li" }) {
  const p = size === "lg" ? "p-5" : size === "sm" ? "p-4" : "";
  return <As className={`rounded-[20px] border border-line/30 bg-surface shadow-card ${p} ${className}`}>{children}</As>;
}

/** Botón primario: #007BFF, radio 12, 12px vertical, ancho completo, sombra azul al 20%, escala 0.95 al tocar. */
export function PrimaryButton({ className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-white shadow-btn transition active:scale-95 disabled:opacity-50 ${className}`} />;
}

/** Caption: 10px, uppercase, tracking-wider. */
export function Caption({ className = "", children }: Div) {
  return <p className={`text-[10px] font-semibold uppercase tracking-wider text-sub ${className}`}>{children}</p>;
}

/** Barra de progreso: 4px (sm) o 10px (lg) de alto. */
export function ProgressBar({ pct, color = "bg-primary", size = "sm", label, className = "" }: { pct: number; color?: string; size?: "sm" | "lg"; label?: string; className?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100} aria-label={label}
      className={`${size === "lg" ? "h-2.5" : "h-1"} overflow-hidden rounded-full bg-tag/50 ${className}`}>
      <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${w}%` }} />
    </div>
  );
}

/** Tarjeta chica de dato: caption + monto + barra opcional. Si tiene onClick u href, es tocable. */
export function StatCard({ label, value, icon, tone = "text-muted", bar, className = "", onClick, href, ariaLabel }: {
  label: string; value: React.ReactNode; icon?: string; tone?: string; bar?: { pct: number; color: string }; className?: string;
  onClick?: () => void; href?: string; ariaLabel?: string;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-sub">{label}</span>
        {icon && <Icon name={icon} className={`h-3.5 w-3.5 ${tone}`} strokeWidth={2.6} />}
      </span>
      <span className="mt-1 block truncate text-lg font-bold leading-tight tabular-nums">{value}</span>
      {bar && <ProgressBar pct={bar.pct} color={bar.color} className="mt-2" />}
    </>
  );
  const cls = `block w-full rounded-[20px] border border-line/30 bg-surface p-4 text-left shadow-card transition active:scale-95 ${className}`;
  if (href) return <Link href={href} aria-label={ariaLabel} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} aria-label={ariaLabel} className={cls}>{body}</button>;
  return <div className={cls.replace(" active:scale-95", "")}>{body}</div>;
}

/** Control segmentado (pestañas): botones (onChange) o links (href). */
export function SegmentedControl<T extends string>({ items, value, onChange, className = "", label }: {
  items: { value: T; label: React.ReactNode; href?: string }[]; value: T; onChange?: (v: T) => void; className?: string; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={`flex rounded-xl bg-bg/60 p-1 ${className}`}>
      {items.map((it) => {
        const on = it.value === value;
        const cls = `flex-1 rounded-lg px-3 py-1 text-center text-xs font-semibold transition active:scale-95 ${on ? "bg-surface text-white shadow-card" : "text-sub hover:text-muted"}`;
        return it.href
          ? <Link key={it.value} href={it.href} role="tab" aria-selected={on} scroll={false} className={cls}>{it.label}</Link>
          : <button key={it.value} type="button" role="tab" aria-selected={on} onClick={() => onChange?.(it.value)} className={cls}>{it.label}</button>;
      })}
    </div>
  );
}

/** Ítem de checklist: casilla (tildar) + nombre (link opcional) + detalle + monto. */
export function ChecklistItem({ checked, busy = false, disabled = false, onToggle, name, href, detail, amount, amountTone = "", error }: {
  checked: boolean; busy?: boolean; disabled?: boolean; onToggle?: () => void; name: string; href?: string; detail?: React.ReactNode;
  amount: React.ReactNode; amountTone?: string; error?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" role="checkbox" aria-checked={checked} disabled={checked || disabled} onClick={onToggle}
        aria-label={checked ? `${name} pagado` : `Pagar ${name}`}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border-2 transition active:scale-95 ${checked ? "border-pos bg-pos text-white" : "border-dot hover:border-primary"}`}>
        {checked ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3.2} /> : busy ? <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-dot border-t-primary" /> : null}
      </button>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex min-w-0 items-baseline gap-1.5">
          {href
            ? <Link href={href} className={`min-w-0 truncate text-xs font-semibold hover:underline ${checked ? "text-sub line-through" : ""}`}>{name}</Link>
            : <span className={`min-w-0 truncate text-xs font-semibold ${checked ? "text-sub line-through" : ""}`}>{name}</span>}
          {detail && <span className="shrink-0 text-[10px] text-sub">{detail}</span>}
        </span>
        {error && <span role="alert" className="block truncate text-[10px] font-semibold text-neg">{error}</span>}
      </span>
      <span className={`shrink-0 text-xs font-bold tabular-nums ${checked ? "text-pos" : amountTone}`}>{amount}</span>
    </div>
  );
}
