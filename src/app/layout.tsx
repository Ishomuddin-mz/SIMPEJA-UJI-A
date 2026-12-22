import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { isPrivatePreview, siteUrl } from "@/lib/site";
import "@fontsource/lilita-one/latin.css";
import "@fontsource/andika/latin-400.css";
import "@fontsource/andika/latin-700.css";
import "./globals.css";

const DESCRIPTION = "Gim 3D bergaya balok untuk belajar pecahan. Buka kotak misteri, jawab soal, dan rebut peringkat bersama teman sekelas.";

/** Shared links need absolute picture addresses, so the host comes from the request. */
export async function generateMetadata(): Promise<Metadata> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const protocol = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return {
    metadataBase: new URL(siteUrl ?? `${protocol.split(",")[0]}://${host.split(",")[0]}`),
    title: { default: "SIMPECA: petualangan 3D soal pecahan", template: "%s | SIMPECA" },
    description: DESCRIPTION,
    applicationName: "SIMPECA",
    appleWebApp: { capable: true, title: "SIMPECA", statusBarStyle: "black-translucent" },
    openGraph: { siteName: "SIMPECA", locale: "id_ID", type: "website", title: "Ayo main SIMPECA bareng!", description: DESCRIPTION },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1597cf",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" data-site={siteUrl ?? undefined} data-locked={isPrivatePreview || undefined}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
