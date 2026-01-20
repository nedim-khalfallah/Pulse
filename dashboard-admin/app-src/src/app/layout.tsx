import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Navbar from "@/components/layout/Navbar";
import ScrollSidebar from "@/components/layout/ScrollSidebar";
import MainWrapper from "@/components/layout/MainWrapper";
import "./globals-new.css";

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
        <Navbar />
        <ScrollSidebar />
        <MainWrapper>
          <main style={{
            marginTop: 'var(--navbar-height)',
            minHeight: 'calc(100vh - var(--navbar-height))'
          }}>
            {children}
          </main>
        </MainWrapper>
      </body>
    </html>
  );
}
