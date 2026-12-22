import type { Metadata } from "next";

export const metadata: Metadata = { title: "Faça seu pedido", robots: { index: false } };

export default function PedirLayout({ children }: { children: React.ReactNode }) {
  return children;
}
