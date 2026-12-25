"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import CardapioDeComidas from "../../_suave/cardapio/CardapioDeComidas";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";

// Cardápio do salão: só as comidas e bebidas que o salão oferece. A tabela de preços dos serviços fica em "Tabela de serviços".
export default function CardapioPage() {
  const { empresa } = useEmpresa();
  const router = useRouter();
  const temComidas = empresa?.tipoNegocio === "Beleza";

  // Quem não é salão (e links antigos de "Cardápio" com os serviços) vai para a tabela de serviços.
  useEffect(() => {
    if (empresa && !temComidas) router.replace("/tabela-de-servicos");
  }, [empresa?.id, temComidas]);

  if (!empresa || !temComidas) return null;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <h1 data-ajuda="cardapio-comidas" className="text-2xl font-bold tracking-tight">Comidas e bebidas</h1>
      <p className={`mb-4 text-sm ${SUAVE.textoSuave}`}>As comidas e bebidas que você oferece no salão.</p>
      <CardapioDeComidas />
    </main>
  );
}
