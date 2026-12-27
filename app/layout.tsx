import type { Metadata, Viewport } from "next";
import { VT323 } from "next/font/google";
import "./globals.css";

const vt323 = VT323({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-vt323",
});

export const metadata: Metadata = {
  title: "KRILLPOD",
  description: "Krillion with your pod. Dive with friends.",
  openGraph: {
    title: "KRILLPOD",
    description: "Krillion with your pod. Dive with friends.",
    siteName: "Krillpod",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "KRILLPOD",
    description: "Krillion with your pod. Dive with friends.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Deliberately NOT locking zoom (no maximumScale / userScalable) — keep
  // pinch-to-zoom available for accessibility.
  themeColor: "#050a14",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning /* the landing page's script marks it */ className={`${vt323.variable} h-full`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
