import type { Metadata } from "next";

export const metadata: Metadata = { title: "Faça seu pedido" };

export default function LojaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
