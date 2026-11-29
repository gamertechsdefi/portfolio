import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Gamer",
  description: "Personal website",
};

const navLinks = [
  { href: "/projects", label: "Projects" },
  { href: "/listenings", label: "Listenings"}
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <header className="border-b border-neutral-200 px-6 py-4">
          <div className="mx-auto flex max-w-3xl flex-wrap items-baseline gap-x-6 gap-y-2">
            <Link href="/" className="text-base font-normal no-underline text-foreground">
              Gamer
            </Link>
            <nav className="flex flex-wrap gap-x-5 gap-y-1">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-sm no-underline text-foreground hover:underline"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
