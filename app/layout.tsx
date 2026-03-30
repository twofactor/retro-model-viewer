import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ISO-VIEWER 95",
  description: "Isometric GLB viewer and sprite export (from Pogicity).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
