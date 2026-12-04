import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "dTAO Stats — Bittensor subnet tokenomics",
  description:
    "Prices, pools, locked τ, yields and deregistration risk for every Bittensor subnet, refreshed from dtaostats.io.",
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title: "dTAO Stats — Bittensor subnet tokenomics",
    description:
      "Prices, pools, locked τ, yields and deregistration risk for every Bittensor subnet, refreshed from dtaostats.io.",
    type: "website",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Applies the saved theme before the first paint so the page never flashes the wrong colours.
const themeScript = `try{var t=localStorage.getItem("dtao-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a
          href="#main"
          className="absolute -left-[999px] top-2 z-30 rounded-md bg-panel px-3 py-2 focus:left-2"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
