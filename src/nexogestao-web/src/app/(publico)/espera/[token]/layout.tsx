import type { Metadata } from "next";

export const metadata: Metadata = { title: "Horário para você", robots: { index: false } };

export default function EsperaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
