import "./globals.css";
import { Inter } from "next/font/google";

// Antes de pintar: si este dispositivo tenía los montos ocultos, se ocultan sin parpadeo (ver HideAmounts.tsx).
const HIDE_SCRIPT = `try{if(localStorage.getItem("finanapp_hide_amounts")==="1")document.documentElement.setAttribute("data-hide-amounts","")}catch(e){}`;

// Diseño UX Pilot: Inter 300-700 y un solo tema oscuro (clase "dark" fija en <html>).
const sans = Inter({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-sans" });
export const metadata = {
  title: "Finanapp",
  description: "Las cuentas de casa, más simples juntos",
  applicationName: "Finanzas del Hogar",
  // PWA: manifest (public/manifest.json) e íconos FH (generados con scripts/generate-icons.mjs).
  manifest: "/manifest.json",
  icons: { icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  // iPhone: abre a pantalla completa (sin barra de Safari) con el nombre corto debajo del ícono.
  appleWebApp: { capable: true, title: "Finanzas Hogar", statusBarStyle: "black-translucent" as const },
  formatDetection: { telephone: false },
  other: { "mobile-web-app-capable": "yes" },
};
export const viewport = { themeColor: "#0F172A", width: "device-width", initialScale: 1, viewportFit: "cover" as const };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`dark ${sans.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: HIDE_SCRIPT }} /></head>
      <body className="font-sans">{children}</body>
    </html>
  );
}
