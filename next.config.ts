import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/api/student/fees/receipts/*": [
      "./node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff",
      "./node_modules/pdfkit/js/data/**/*",
    ],
  },
  outputFileTracingRoot: path.resolve(__dirname),
};

export default nextConfig;
