import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { ConsoleProvider } from "../context/ConsoleProvider";
import { ToastProvider } from "../components/ui";
import { Shell } from "../components/shell/Shell";

// UI / body / data - Inter: crisp at small sizes, real tabular figures for numbers.
const body = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});
// Display / headings - characterful but professional grotesk.
const display = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});
// Numerics / IDs / plate-hashes - monospace.
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "Parkalore - Parking Enforcement Intelligence",
  description:
    "Predict tomorrow's parking hotspots, rank them by traffic impact, and dispatch enforcement - a decision console for Bengaluru.",
};

export default function RootLayout({ children }) {
  // The console is the app — it lives at the root. Every route renders inside the
  // shell (brand rail, top bar, nav), so the providers + Shell wrap the whole tree.
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <ConsoleProvider>
          <ToastProvider>
            <Shell>{children}</Shell>
          </ToastProvider>
        </ConsoleProvider>
      </body>
    </html>
  );
}
