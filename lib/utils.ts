import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "label",
            "body-sm",
            "body",
            "body-md",
            "title-sm",
            "title",
            "title-lg",
            "display",
            "display-lg",
            "display-xl",
          ],
        },
      ],
      rounded: [{ rounded: ["base", "control", "panel", "pill"] }],
      shadow: [{ shadow: ["flat", "raised", "lifted", "overlay"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return customTwMerge(clsx(inputs));
}

export function formatRollNumber(classNum: number, sessionName: string, roll: number): string {
  const classStr = String(classNum).padStart(2, "0");
  const sessionStr = sessionName.replace("-", ""); // e.g. "2026-27" -> "202627" or "2627"
  const cleanSession = sessionStr.length === 6 ? sessionStr.substring(2) : sessionStr; // "2627"
  const rollStr = String(roll).padStart(3, "0");
  return `${classStr}-${cleanSession}-${rollStr}`;
}
