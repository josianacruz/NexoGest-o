"use client";

import CardapioDeServicos from "../../_suave/cardapio/CardapioDeServicos";
import { SUAVE } from "../../_suave/tokens";

// Tabela de serviços: os serviços e os preços prontos para mandar às clientes (WhatsApp, imagem, PDF ou link).
export default function TabelaDeServicosPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Mandar preços no WhatsApp</h1>
      <p className={`mb-4 text-sm ${SUAVE.textoSuave}`}>Seus serviços e preços prontos para mandar às clientes.</p>
      <CardapioDeServicos />
    </main>
  );
}
