"use client";

import { useParams } from "next/navigation";
import TelaDoRelatorio from "../../../relatorios/TelaDoRelatorio";

// Um relatório do estoque aberto a partir do Depósito.
export default function RelatorioDoDeposito() {
  const tipo = String(useParams().tipo ?? "");
  return <TelaDoRelatorio key={tipo} tipo={tipo} voltar={{ href: "/deposito/relatorios", nome: "Relatórios do depósito" }} />;
}
