import { NextRequest, NextResponse } from "next/server";
import { getAnySession } from "@/lib/auth/session";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(req: NextRequest) {
  const session = await getAnySession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const topic = searchParams.get("topic") || "concept";
  const subject = escapeXml(searchParams.get("subject") || "ICSE Science");
  const title = escapeXml(searchParams.get("title") || "Visual Concept Card");

  if (topic === "ice-float") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0d1726"/><stop offset="100%" stop-color="#0c2840"/></linearGradient>
        <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d8f3ff" stop-opacity="0.95"/><stop offset="100%" stop-color="#7fd3f7" stop-opacity="0.72"/></linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#sky)"/>
      <rect x="0" y="210" width="800" height="240" fill="#0b3654" opacity="0.88"/>
      <path d="M0 210 Q140 198 280 210 T560 210 T800 210 L800 224 L0 224 Z" fill="#4fb3e8" opacity="0.35"/>
      <polygon points="315,155 485,155 520,220 465,365 340,382 282,225" fill="url(#ice)" stroke="#bcebff" stroke-width="2.5"/>
      <circle cx="375" cy="245" r="24" fill="none" stroke="#102a43" stroke-width="2" stroke-dasharray="4 3" opacity="0.55"/>
      <circle cx="430" cy="285" r="20" fill="none" stroke="#102a43" stroke-width="2" stroke-dasharray="4 3" opacity="0.55"/>
      <text x="48" y="64" fill="#D9BC85" font-family="Inter, sans-serif" font-size="18" font-weight="700" letter-spacing="2">ICSE PHYSICS · DENSITY &amp; BUOYANCY</text>
      <text x="48" y="106" fill="#F4F0E8" font-family="Inter, sans-serif" font-size="34" font-weight="800">Ice (0.92 g/cm³) Floats on Water (1.00 g/cm³)</text>
      <rect x="48" y="370" width="230" height="44" rx="10" fill="#101114" fill-opacity="0.82" stroke="#D9BC85" stroke-opacity="0.5"/>
      <text x="68" y="398" fill="#D9BC85" font-family="Inter, sans-serif" font-size="16" font-weight="700">9% Volume Expansion at 0°C</text>
    </svg>`;
    return new NextResponse(svg, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
    });
  }

  if (topic === "java-loops") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" width="600" height="840">
      <rect width="600" height="840" fill="#101114"/>
      <rect x="36" y="48" width="528" height="744" rx="26" fill="#191A1F" stroke="#303137" stroke-width="2"/>
      <text x="68" y="114" fill="#D9BC85" font-family="Inter, sans-serif" font-size="18" font-weight="700" letter-spacing="2">ICSE JAVA (BLUEJ) · HINGLISH SHORT</text>
      <text x="68" y="164" fill="#F4F0E8" font-family="Inter, sans-serif" font-size="30" font-weight="800">Nested Loop Pattern Rule</text>
      <rect x="68" y="210" width="464" height="220" rx="18" fill="#101114" stroke="#D9BC85" stroke-opacity="0.4"/>
      <text x="96" y="266" fill="#D9BC85" font-family="monospace" font-size="22" font-weight="700">for (int i = 1; i &lt;= 4; i++) {</text>
      <text x="122" y="314" fill="#93C5FD" font-family="monospace" font-size="22" font-weight="700">for (int j = 1; j &lt;= i; j++)</text>
      <text x="148" y="356" fill="#F4F0E8" font-family="monospace" font-size="21">System.out.print("* ");</text>
      <text x="122" y="400" fill="#34D399" font-family="monospace" font-size="21">System.out.println(); // New row</text>
      <rect x="68" y="468" width="464" height="260" rx="18" fill="#131418" stroke="#303137"/>
      <text x="96" y="514" fill="#A5A3A1" font-family="Inter, sans-serif" font-size="17" font-weight="700">OUTER LOOP = ROWS (i) · INNER LOOP = COLUMNS (j)</text>
      <text x="96" y="572" fill="#D9BC85" font-family="monospace" font-size="30" font-weight="800">i=1  →  *</text>
      <text x="96" y="616" fill="#D9BC85" font-family="monospace" font-size="30" font-weight="800">i=2  →  * *</text>
      <text x="96" y="660" fill="#D9BC85" font-family="monospace" font-size="30" font-weight="800">i=3  →  * * *</text>
      <text x="96" y="704" fill="#D9BC85" font-family="monospace" font-size="30" font-weight="800">i=4  →  * * * *</text>
    </svg>`;
    return new NextResponse(svg, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
    });
  }

  const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
    <rect width="800" height="450" fill="#101114"/>
    <rect x="32" y="32" width="736" height="386" rx="24" fill="#191A1F" stroke="#303137" stroke-width="2"/>
    <text x="64" y="96" fill="#D9BC85" font-family="Inter, sans-serif" font-size="18" font-weight="700" letter-spacing="2">${subject.toUpperCase()} · SYLLABUS CONCEPT CARD</text>
    <text x="64" y="168" fill="#F4F0E8" font-family="Inter, sans-serif" font-size="34" font-weight="800">${title.slice(0, 42)}</text>
    <rect x="64" y="310" width="260" height="52" rx="14" fill="#D9BC85"/>
    <text x="92" y="343" fill="#101114" font-family="Inter, sans-serif" font-size="18" font-weight="800">Tap to Attempt Quick Quiz →</text>
  </svg>`;
  return new NextResponse(fallbackSvg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
  });
}
