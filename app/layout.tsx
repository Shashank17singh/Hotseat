import type { Metadata, Viewport } from "next";
import "./app.css";

export const metadata: Metadata = {
  title: "Hotseat, AI mock interviews",
  description: "A spoken mock interview built from your resume, with honest feedback.",
  twitter: {
    card: "summary_large_image",
    images: ["https://hotseat-black-chi.vercel.app/social-preview.png"],
  },
  openGraph: {
    type: "website",
    url: "https://hotseat-black-chi.vercel.app/",
    siteName: "Hotseat",
    title: "Hotseat, AI mock interviews",
    description: "A spoken mock interview built from your resume, with honest feedback.",
    images: [
      {
        url: "https://hotseat-black-chi.vercel.app/social-preview.png",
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
      <body>{children}</body>
    </html>
  );
}
