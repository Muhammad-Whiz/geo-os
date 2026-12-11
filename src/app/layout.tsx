import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GEO-OS | The professional geospatial operating system",
  description:
    "One professional workspace for GIS, surveying, remote sensing, photogrammetry, 3D and every geospatial discipline. Built on a shared open core with a 1,290-feature engineering catalogue of record.",
};

export const viewport: Viewport = {
  themeColor: "#070b08",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-[#070b08] text-zinc-200 antialiased">{children}</body>
    </html>
  );
}
