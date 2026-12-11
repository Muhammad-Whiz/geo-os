import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { GeoOsProviders } from "@/components/geoos/providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "GEO-OS | Professional Geospatial Operating System",
  description:
    "A professional modular geospatial operating system: map canvas, geodesic analysis tools, dataset ingestion, coordinate conversion, live climate and routing, and the 1,290 feature catalogue across 26 departments.",
  applicationName: "GEO-OS",
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} dark`}>
      <body className="font-sans antialiased">
        <GeoOsProviders>{children}</GeoOsProviders>
      </body>
    </html>
  );
}
