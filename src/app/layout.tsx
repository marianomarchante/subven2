import type { Metadata } from "next";
import { DEFAULT_ORGANIZATION_NAME } from "@/lib/org-config";
import "./globals.css";

export const metadata: Metadata = {
  title: `SIGESUB · ${DEFAULT_ORGANIZATION_NAME}`,
  description:
    "Plataforma institucional para el control presupuestario, seguimiento de subvenciones concedidas, proyectos de inversión y expedientes vinculados.",
  icons: {
    icon: "/api/emblem",
    shortcut: "/api/emblem",
    apple: "/api/emblem",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="antialiased selection:bg-slate-900 selection:text-white">
        {children}
      </body>
    </html>
  );
}
