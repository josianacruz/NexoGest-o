import type { Metadata } from "next";

export const metadata: Metadata = { title: "Seu horário", robots: { index: false } };

export default function LembreteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
