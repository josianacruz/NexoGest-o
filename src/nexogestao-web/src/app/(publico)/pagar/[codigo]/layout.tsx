import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pagar com Pix", robots: { index: false } };

export default function PagarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
