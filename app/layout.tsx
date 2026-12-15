import { SyncMonitor } from "@/components/SyncMonitor";
import { OfflineSupport } from "@/components/Install";
import type { Metadata, Viewport } from "next";
import "./app.css";
import { ProgressRetry } from "@/components/ProgressRetry";

const previewImage = "https://hotseat-black-chi.vercel.app/social-preview.png";

export const metadata: Metadata = {
  title: "Hotseat, AI mock interviews",
  description: "A spoken mock interview built from your resume, with honest feedback.",
  twitter: {
    card: "summary_large_image",
    images: [previewImage],
  },
  openGraph: {
    type: "website",
    url: "https://hotseat-black-chi.vercel.app/",
    siteName: "Hotseat",
    title: "Hotseat, AI mock interviews",
    description: "A spoken mock interview built from your resume, with honest feedback.",
    images: [
      {
        url: previewImage,
        width: 1200,
        height: 630,
        alt: "Hotseat mock interview home page",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0f1a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><OfflineSupport /><ProgressRetry /><SyncMonitor />{children}</body>
    </html>
  );
}
