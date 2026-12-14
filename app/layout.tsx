import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Plus_Jakarta_Sans, Oswald } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/components/ui/theme-provider";
import { LiquidEffectsOverlay } from "@/components/ui/liquid-effects";
import "./globals.css";
import "./portal-palette.css";

/**
 * Plus Jakarta Sans, loaded through the Next.js font pipeline so the browser
 * downloads a self-hosted, subsetted, preloaded file instead of reaching out to
 * a third party at runtime.
 *
 * DESIGN.md section 4 names this family as the intended face; until now it was
 * only present in the CSS fallback chain, so every screen actually rendered in
 * the platform UI font and the declared `cv02/cv03/cv04/cv11/ss01` feature
 * settings were inert.
 *
 * `variable` publishes the family as `--font-plus-jakarta`, which the token in
 * tailwind.config.ts (`fontFamily.sans`) and the body rule in globals.css both
 * read. One source, so the face cannot drift between the config and the page.
 */
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plus-jakarta",
});

/*
 * Oswald — the landing page's display face ONLY.
 *
 * WHY A SECOND FAMILY
 *
 * The application's contract face is Plus Jakarta Sans, used for every piece of
 * body and UI copy in the product. A geometric sans cannot carry an oversized
 * condensed editorial headline: at the sizes the landing hero runs, wide letterforms
 * either wrap into ragged four-word stacks or push the line count past what fits
 * on a 360px phone. A genuinely condensed, tall face is what makes the hero
 * possible at all.
 *
 * WHY OSWALD SPECIFICALLY
 *
 * It occupies the same role as the condensed display face in the reference design
 * language, is a variable font with REAL weights up to 700 (so nothing is
 * faux-bolded), and ships through `next/font` — self-hosted, subsetted and
 * preloaded, no third-party request at runtime, and no new npm dependency.
 *
 * Bebas Neue and Anton were the other candidates. Both are single-weight (400)
 * despite appearing bold, so asking for 700 would synthesise a smeared faux bold.
 *
 * SCOPE
 *
 * `--font-oswald` is consumed ONLY by components/landing/landing.css. No
 * application screen references it, and `fontFamily.sans` in tailwind.config.ts is
 * untouched, so nothing on the admin, student or practice side can change
 * appearance. `display: "swap"` means a slow connection renders the hero in the
 * fallback condensed stack rather than blocking on the webfont.
 */
const oswald = Oswald({
  subsets: ["latin"],
  display: "swap",
  weight: ["500", "600", "700"],
  variable: "--font-oswald",
});

export const metadata: Metadata = {
  title: "Mindora",
  description: "Academic Management, Examination & Student Mastery Platform — Maintained by Saif",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // DESIGN.md section 10: user zoom must not be disabled. `maximumScale` and
  // `userScalable` were both set here, which switched off pinch-zoom for EVERY
  // route in the app — a WCAG 1.4.4 failure on an exam surface where a student
  // may need to magnify a question. Omitted deliberately; do not re-add.
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  /*
   * Both variables are published on <html> so each font is fetched once for the
   * whole app. Only the landing subtree opts into the display face; the extra
   * custom property is inert on every application screen.
   */
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${oswald.variable}`}>
      <body className="min-h-screen bg-surface-page text-ink-900 antialiased flex flex-col">
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-M8T4Z8RK"
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        <Script
          id="ml-gtm-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){window.dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('js', new Date());
              (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
              new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
              j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
              'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
              })(window,document,'script','dataLayer','GTM-M8T4Z8RK');
            `,
          }}
        />
        {/*
          Toast is the single presentation for the transient result of a
          completed action, so its provider lives at the root: any screen can
          raise one without owning a toast container.
        */}
        <ToastProvider>
          <ThemeProvider>
            {children}
            <LiquidEffectsOverlay />
          </ThemeProvider>
        </ToastProvider>
      </body>
    </html>
  );
}