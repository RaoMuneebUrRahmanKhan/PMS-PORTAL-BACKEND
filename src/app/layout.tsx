import type { Metadata } from "next";
import { Jost, Oswald } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const jost = Jost({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const oswald = Oswald({
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "DaVinci Dental PMS",
    template: "%s | DaVinci Dental PMS",
  },
  description:
    "Centralized multi-branch Dental Clinic Management System for clinical operations, patient care, and branch administration.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jost.variable} ${oswald.variable}`}>
      <body className="font-sans min-h-screen bg-background text-foreground">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
