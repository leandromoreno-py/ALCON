import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ALCON",
  description: "Gerador de documentos e receituários a partir dos dados clínicos",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
