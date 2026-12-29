import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "Second Brain - AI-Powered Autonomous Event Operations",
  description: "Digital operations team for event organizers with 6 collaborating AI agents.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-surface-50 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
