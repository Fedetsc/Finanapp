"use client";
// Resumen: mini-card (título chico, valor grande, gráfico chico). Al tocarla abre el detalle grande desde abajo.
import { useRef } from "react";
import { Icon } from "./ui";

export default function ChartCard({ title, value, sub, mini, detailTitle, children }: {
  title: string; value: React.ReactNode; sub?: React.ReactNode; mini: React.ReactNode; detailTitle: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => { const x = ref.current; if (!x?.open || x.classList.contains("closing")) return; x.classList.add("closing"); setTimeout(() => { x.classList.remove("closing"); x.close(); }, 200); };
  return (
    <>
      <div role="button" tabIndex={0} onClick={() => ref.current?.showModal()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ref.current?.showModal(); } }}
        aria-haspopup="dialog" aria-label={`${title}: ver detalle`}
        className="card flex min-h-0 cursor-pointer flex-col !p-3 text-left transition hover:ring-2 hover:ring-line active:scale-[.98]">
        <span className="flex items-center justify-between gap-1 text-[11px] font-semibold text-muted"><span className="truncate">{title}</span><Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0" /></span>
        <span className="mt-0.5 truncate text-base font-extrabold leading-tight tabular-nums">{value}</span>
        {sub && <span className="truncate text-[11px] leading-tight text-muted">{sub}</span>}
        {/* El gráfico chico: tocarlo muestra el tooltip; el resto de la card abre el detalle. */}
        <span className="mt-1.5 block min-h-0 flex-1" onClick={(e) => e.stopPropagation()}>{mini}</span>
      </div>
      <dialog ref={ref} aria-label={detailTitle} className="sheet bg-transparent text-text backdrop:bg-black/50"
        onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="flex max-h-[85dvh] flex-col rounded-t-[28px] bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-fab">
          <span aria-hidden="true" className="mx-auto block h-1.5 w-10 shrink-0 rounded-full bg-line" />
          <div className="mt-3 flex shrink-0 items-center justify-between">
            <h2 className="text-lg font-extrabold">{detailTitle}</h2>
            <button type="button" onClick={close} aria-label="Cerrar" className="rounded-full p-1.5 text-muted hover:bg-bg"><Icon name="x" className="h-5 w-5" /></button>
          </div>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </div>
      </dialog>
    </>
  );
}
