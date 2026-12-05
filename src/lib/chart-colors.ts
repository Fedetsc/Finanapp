// Paleta de los gráficos. SIN "use client": la usan el servidor (asigna un color fijo
// por categoría) y los componentes de gráficos del navegador.
// Solo colores del sistema UX Pilot (globals.css).
export const COLORS = ["rgb(var(--primary))", "rgb(var(--pos))", "rgb(var(--warn))", "rgb(var(--neg))", "rgb(var(--muted))", "rgb(var(--dot))", "rgb(var(--sub))", "rgb(var(--tag))"];

export const CHART = { income: "rgb(var(--pos))", expense: "rgb(var(--neg))", grid: "rgb(var(--line))", axis: "rgb(var(--sub))" } as const;

export type Slice = { name: string; value: number; color: string };
