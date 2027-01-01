import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Jost } from "next/font/google";
import { Toaster } from "react-hot-toast";
import "./globals.css";
import PWAProvider from "@/components/PWAProvider";
import { businessInfo } from "@/config/business";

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
  title: businessInfo.seo.title,
  description: businessInfo.seo.description,
  openGraph: {
    title: businessInfo.seo.title,
    description: businessInfo.seo.description,
    siteName: businessInfo.name,
    locale: "en_IN",
    type: "website",
  },
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/icon-192.svg",
  },
};

const localBusinessSchema = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  name: businessInfo.name,
  description: businessInfo.seo.description,
  foundingDate: String(businessInfo.established),
  telephone: businessInfo.contact.primary.display,
  address: {
    "@type": "PostalAddress",
    streetAddress: businessInfo.address.street,
    addressLocality: businessInfo.address.city,
    addressRegion: businessInfo.address.state,
    postalCode: businessInfo.address.postalCode,
    addressCountry: "IN",
  },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ],
      opens: "09:30",
      closes: "20:00",
    },
  ],
  sameAs: [
    businessInfo.social.instagram,
    businessInfo.social.youtube,
    businessInfo.social.justdial,
  ],
};

export const viewport: Viewport = {
  themeColor: "#100E0D",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${cormorant.variable} ${jost.variable} antialiased w-full`} suppressHydrationWarning>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessSchema) }}
        />
        <PWAProvider>
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: '#1a1410',
                color: '#f6ead7',
                border: '1px solid rgba(201, 165, 108, 0.45)',
                borderRadius: '8px',
                fontFamily: 'var(--font-jost), sans-serif',
                fontSize: '13px',
              },
              success: {
                iconTheme: { primary: '#c9a56c', secondary: '#16100b' },
              },
              error: {
                iconTheme: { primary: '#f87171', secondary: '#16100b' },
              },
            }}
          />
          <div className="w-full overflow-x-clip">
            {children}
          </div>
        </PWAProvider>
      </body>
    </html>
  );
}
