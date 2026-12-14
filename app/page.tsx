import { Fraunces } from "next/font/google";
import "@/components/landing/landing.css";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingMotionRoot } from "@/components/landing/landing-motion-root";
import { WhatsAppStickyButton } from "@/components/ui/whatsapp-sticky";
import { getLandingAnalyticsSummary } from "@/lib/services/landing-analytics.service";
import {
  Hero,
  PlatformStatement,
  ExamsSection,
  PracticeSection,
  ReviewSection,
  ResultsSection,
  AnalyticsSection,
  FinalCta,
  LandingFooter,
} from "@/components/landing/landing-sections";

export const dynamic = "force-dynamic";

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600"],
  variable: "--font-fraunces",
});

/**
 * Modern Learners — Saif Classes. The public landing page.
 *
 * WHAT THIS ROUTE IS
 *
 * The entrance to the product, and the only unauthenticated screen in it. It
 * carries its own dark editorial visual system (components/landing/landing.css),
 * scoped entirely under `.lg-root`, and is composed here from that folder's
 * components.
 *
 * WHY THE COMPOSITION IS SPLIT ACROSS FILES
 *
 * This route is a server component. Only `landing-motion-root.tsx` (which owns
 * the scroll observer) and `landing-nav.tsx` (which owns the overlay menu) are
 * client components, so the hero, the storytelling sections and the footer all
 * ship as static HTML. The page is complete and readable with JavaScript
 * disabled; the only things lost are the reveal animation and the menu.
 *
 * VISUAL SCOPE — THE IMPORTANT BOUNDARY
 *
 * `.lg-root` exists only on this route. The admin console, the student portal,
 * Practice, the exam runner, the result pages and the report card keep the
 * existing light "Calibrated Academic" design system and are untouched by this
 * page's tokens, fonts, grid or motion. DESIGN.md section 18 records this.
 *
 * CONTENT HONESTY
 *
 * Every capability named on this page corresponds to a route or service that
 * exists in the repository, and the two numerals shown ("7" question types, "2"
 * learning modes) are asserted against code. There are no student counts, pass
 * rates, testimonials, ratings or institutional claims, because there is no
 * source data for them. See components/landing/landing-sections.tsx.
 */

export default async function HomePage() {
  const analytics = await getLandingAnalyticsSummary();

  return (
    <LandingMotionRoot>
      <div className={fraunces.variable}>
        <div className="lg-root" data-landing-root>
          <a
            href="#platform"
            className="sr-only-focusable"
            style={{ position: "absolute", left: "1rem", top: "1rem", zIndex: 80 }}
          >
            Skip to content
          </a>

          <LandingNav />

          <main id="main-content">
            <Hero />
            <AnalyticsSection analytics={analytics} />
            <PlatformStatement />
            <ExamsSection />
            <PracticeSection />
            <ReviewSection />
            <ResultsSection />
            <FinalCta />
          </main>

          <LandingFooter />
        </div>
      </div>
      <WhatsAppStickyButton />
    </LandingMotionRoot>
  );
}
