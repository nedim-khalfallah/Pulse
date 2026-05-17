import type { Metadata } from "next";
import { Lato, DM_Serif_Display } from "next/font/google";
import ClientLayout from "@/components/providers/ClientLayout";
import "./globals-new.css";
import "@/styles/themes.css";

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
  title: "Pulse Admin Dashboard",
  description: "Enterprise security monitoring and intrusion detection system",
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
    <html lang="en" data-theme="light">
      <body className={`${lato.variable} ${dmSerifDisplay.variable}`}>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
