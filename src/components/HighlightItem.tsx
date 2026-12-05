"use client";
import { useEffect } from "react";

/** Si la lista se abre con ?id=, lleva el elemento `#<prefix><id>` a la vista y lo resalta 2 segundos. */
export default function HighlightItem({ id, prefix }: { id?: string; prefix: string }) {
  useEffect(() => {
    if (!id) return;
    const el = document.getElementById(prefix + id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-primary", "bg-primary/5");
    const t = setTimeout(() => el.classList.remove("ring-2", "ring-primary", "bg-primary/5"), 2000);
    return () => clearTimeout(t);
  }, [id, prefix]);
  return null;
}
