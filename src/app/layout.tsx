import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BORN CARE — Attendance Management System | BORN FOUNDATION",
    template: "%s | BORN CARE",
  },
  description: "Private operational attendance management module for BORN FOUNDATION.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen bg-warm-ivory text-main-text antialiased">
        {children}
      </body>
    </html>
  );
}
