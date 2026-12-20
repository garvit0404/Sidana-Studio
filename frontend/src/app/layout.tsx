import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Jost } from "next/font/google";
import { Toaster } from "react-hot-toast";
import "./globals.css";
import CustomCursor from "@/components/CustomCursor";
import PWAProvider from "@/components/PWAProvider";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant-garamond",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const jost = Jost({
  variable: "--font-jost",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Sidana Studios | Legacy of Captured Moments since 1970",
  description: "Five decades of capturing India's most precious moments. Weddings, Pre-Weddings, Cinematic Films, and AI-powered photo delivery.",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/icon-192.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF7F2",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${cormorant.variable} ${jost.variable} antialiased w-full`} suppressHydrationWarning>
        <PWAProvider>
          <CustomCursor />
          <Toaster position="top-center" />
          <div className="w-full overflow-x-clip">
            {children}
          </div>
        </PWAProvider>
      </body>
    </html>
  );
}
