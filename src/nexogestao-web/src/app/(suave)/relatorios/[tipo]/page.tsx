"use client";

import { useParams } from "next/navigation";
import TelaDoRelatorio from "../TelaDoRelatorio";

// Um relatório do estoque aberto a partir da tela de Relatórios.
export default function RelatorioDoEstoque() {
  const tipo = String(useParams().tipo ?? "");
  return <TelaDoRelatorio key={tipo} tipo={tipo} voltar={{ href: "/relatorios", nome: "Relatórios" }} />;
}
