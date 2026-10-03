import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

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

export const metadata: Metadata = {
  title: "Modern Learners — Saif Classes",
  description: "Tuition Academic Management, Examination & Student Performance Platform",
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
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-surface-page text-ink-900 antialiased flex flex-col">
        {/*
          Toast is the single presentation for the transient result of a
          completed action, so its provider lives at the root: any screen can
          raise one without owning a toast container.
        */}
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}