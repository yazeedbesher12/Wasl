import { ApiSessionProvider } from "@/components/connected/session";
import type { Metadata } from "next";
import "./globals.css";
import "./education.css";
import "./vibrant.css";
import "./stage.css";
import "./support.css";
import "./adaptive.css";
import { MotionRoot } from "@/components/motion";

export const metadata: Metadata = {
  title: "وصل | Wasl",
  description: "إدارة منصة وصل · Wasl platform administration",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body><MotionRoot><ApiSessionProvider>{children}</ApiSessionProvider></MotionRoot></body>
    </html>
  );
}
