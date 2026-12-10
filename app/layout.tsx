import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthFrame } from "@/components/auth/auth-frame";
import { resolveSession } from "@/lib/server/session";

// Newsreader (editorial display headings), IBM Plex Sans (UI and tabular figures),
// and IBM Plex Mono (code-like identifiers only), SIL OFL 1.1, self-hosted from
// app/fonts/ so the build never fetches external fonts.
const newsreader = localFont({
  src: "./fonts/Newsreader-Variable.woff2",
  variable: "--font-newsreader",
  weight: "300 700",
  display: "swap",
});
const ibmPlexSans = localFont({
  src: [
    { path: "./fonts/IBMPlexSans-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/IBMPlexSans-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/IBMPlexSans-SemiBold.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});
const ibmPlexMono = localFont({
  src: [
    { path: "./fonts/IBMPlexMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/IBMPlexMono-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Kalos", template: "%s · Kalos" },
  description: "Bayesian optimization for bioprocess development",
};

// Sets `dark` on <html> before first paint, based on a saved preference or
// the OS setting, so there is no flash of the wrong theme. Runs
// synchronously as the browser parses <head>, ahead of hydration - see
// node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md.
const NO_FLASH_THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark")}catch(e){}})()`;

// Every request resolves the session server-side (Better Auth DB lookup, MFA,
// membership from the member table); AuthFrame then picks the frame or
// redirects. Pages that read data must still check for themselves.
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { status } = await resolveSession();
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_THEME_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>
        <AuthFrame state={status}>{children}</AuthFrame>
      </body>
    </html>
  );
}
