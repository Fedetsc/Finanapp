import type { Config } from "tailwindcss";
const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  darkMode: "class", // tema oscuro con la clase "dark" en <html> (ver Theme.tsx)
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: c("bg"), surface: c("surface"), text: c("text"), muted: c("muted"), primary: c("primary"), "primary-2": c("primary-2"),
        secondary: c("secondary"), outer: c("outer"), tag: c("tag"), sub: c("sub"), dot: c("dot"), pos: c("pos"), mint: c("mint"), "mint-soft": c("mint-soft"), neg: c("neg"), warn: c("warn"), line: c("line"),
      },
      borderRadius: { card: "20px" },
      fontFamily: { sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"] },
      boxShadow: {
        // Tokens UX Pilot (DESIGN_SYSTEM.md).
        card: "0 4px 20px rgba(0,0,0,0.25)",
        soft: "0 4px 20px rgba(0,0,0,0.25)",
        fab: "0 10px 15px -3px rgba(0,123,255,.4), 0 4px 6px -4px rgba(0,123,255,.4)",
        btn: "0 10px 15px -3px rgba(0,123,255,.2), 0 4px 6px -4px rgba(0,123,255,.2)",
      },
    },
  },
} satisfies Config;
