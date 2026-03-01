import type { Metadata } from "next";
import { Inter } from "next/font/google";
import ClientLayout from "@/components/providers/ClientLayout";
import "./globals-new.css";
import "@/styles/themes.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "VetraGuard Admin Dashboard",
  description: "Enterprise security monitoring and intrusion detection system",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
