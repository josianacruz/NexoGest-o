import type { NextConfig } from "next";
import { cabecalhosDeSeguranca } from "./src/lib/cabecalhosDeSeguranca";

// Proteções do navegador em todas as páginas do site (ver src/lib/cabecalhosDeSeguranca.ts).
const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: cabecalhosDeSeguranca(process.env.NEXT_PUBLIC_API_URL) }];
  },
};

export default nextConfig;
