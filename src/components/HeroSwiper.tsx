"use client";
// Tarjeta principal de Inicio deslizable: swipe con el dedo, flechas en escritorio y puntitos para saber en cuál estás.
// Las tarjetas 2 en adelante ocupan exactamente el alto de la primera (no salta el layout al deslizar) y no
// scrollean por dentro: el gesto horizontal (touch-pan-x) siempre tiene prioridad.
import { useRef, useState } from "react";
import { Icon } from "./ui";

export default function HeroSwiper({ slides, labels }: { slides: React.ReactNode[]; labels: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const go = (n: number) => { const el = ref.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); };

  return (
    <div className="relative shrink-0" role="region" aria-roledescription="carrusel" aria-label="Resumen">
      <div ref={ref} onScroll={(e) => { const el = e.currentTarget; setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
        className="flex touch-pan-x snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {slides.map((s, k) => (
          <div key={k} role="group" aria-roledescription="tarjeta" aria-label={`${labels[k]} (${k + 1} de ${slides.length})`} className="relative w-full shrink-0 snap-center">
            {k === 0 ? s : <div className="absolute inset-0 overflow-hidden">{s}</div>}
          </div>
        ))}
      </div>
      {/* Puntitos: sobre el borde inferior de la tarjeta, sin sumar alto. */}
      <div className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 gap-1.5">
        {slides.map((_, k) => (
          <button key={k} type="button" onClick={() => go(k)} aria-label={`Ver ${labels[k]}`} aria-current={i === k ? "true" : undefined}
            className={`h-1.5 rounded-full transition-all ${i === k ? "w-4 bg-white" : "w-1.5 bg-white/40"}`} />
        ))}
      </div>
      <button type="button" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Anterior" className="absolute -left-3 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-text shadow-soft disabled:opacity-0 md:flex"><Icon name="chevronLeft" className="h-4 w-4" /></button>
      <button type="button" onClick={() => go(i + 1)} disabled={i === slides.length - 1} aria-label="Siguiente" className="absolute -right-3 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-text shadow-soft disabled:opacity-0 md:flex"><Icon name="chevronRight" className="h-4 w-4" /></button>
    </div>
  );
}
