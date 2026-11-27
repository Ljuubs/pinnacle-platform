import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

// Geist is the Pinnacle body font, self-hosted (no calls to Google Fonts).
// Nohemi (headlines) will be added once the font files are supplied.
const geistSans = GeistSans;

export const metadata: Metadata = {
  title: "Pinnacle",
  description: "Pinnacle assessment platform",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
