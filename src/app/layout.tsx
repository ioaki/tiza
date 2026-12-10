import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Tiza · Tu asistente docente por audio",
  description:
    "Pedile por audio, como en WhatsApp, pruebas y ejercicios para tu curso. Cambialos hablando y compartilos con docentes de todo el país.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#075e54" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-AR" className={`${geist.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
