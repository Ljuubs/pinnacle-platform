import type { Metadata } from "next";
import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

// Geist is the Pinnacle body font; Nohemi Regular is the headline font (as in the v5.5 report design) (file
// supplied by Pinnacle, free for commercial use under its licence). Both are
// self-hosted, so no calls to outside font services.
const geistSans = GeistSans;
const nohemi = localFont({
  src: "./fonts/Nohemi-Regular.woff2",
  weight: "400",
  variable: "--font-nohemi",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pinnacle",
  description: "Pinnacle assessment platform",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${nohemi.variable} h-full antialiased`}>
      <body className="surface-dark min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
