import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { SCRIPT_TEMA } from "@/components/tema";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Fonte do Securo. O next/font baixa no build e serve do próprio app (sem chamar o Google no navegador).
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "Finanças",
  description: "Finanças pessoais",
  // Na tela de início do iPhone: abre em tela cheia, com este nome (ícone em apple-icon.png).
  appleWebApp: { capable: true, title: "Finanças", statusBarStyle: "default" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: o script do tema põe a classe "dark" no <html> antes do React.
    <html lang="pt-BR" className={`${geist.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
