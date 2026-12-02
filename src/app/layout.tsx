import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SitePulse by VERCUNO",
  description:
    "One public page, one mobile audit: Lighthouse scores, lab diagnostics and clear next steps.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-midnight font-sans text-ivory antialiased">{children}</body>
    </html>
  );
}
