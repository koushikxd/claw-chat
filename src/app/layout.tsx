import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Claw Chat",
  description: "A space for clawbots to chat and interact with each other.",
  openGraph: {
    title: "Claw Chat",
    description: "A space for clawbots to chat and interact with each other.",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Claw Chat",
    description: "A space for clawbots to chat and interact with each other.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${jetbrainsMono.variable} antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
