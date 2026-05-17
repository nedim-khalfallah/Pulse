import type { Metadata } from "next";
import { Lato, DM_Serif_Display } from "next/font/google";
import "./globals.css";
import MainLayout from "@/components/layout/MainLayout";

const lato = Lato({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-sans-loaded",
  display: "swap",
});

const dmSerifDisplay = DM_Serif_Display({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-display-loaded",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pulse Super Admin",
  description: "Super Admin Dashboard for Pulse IDS/IPS",
  icons: {
    icon: [
      { url: '/pulse-logo-icon.png', type: 'image/png' },
    ],
    apple: '/pulse-logo-icon.png',
    shortcut: '/pulse-logo-icon.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${lato.variable} ${dmSerifDisplay.variable} antialiased`}
        style={{ fontFamily: 'var(--font-sans)', background: 'var(--bg-primary)', color: 'var(--text-primary)', minHeight: '100vh' }}
      >
        <MainLayout>
          {children}
        </MainLayout>
      </body>
    </html>
  );
}
