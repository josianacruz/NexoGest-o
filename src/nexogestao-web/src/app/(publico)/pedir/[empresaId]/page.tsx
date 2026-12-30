"use client";

import { useParams } from "next/navigation";
import CardapioParaPedir from "../../_Pedir";

// Cardápio pelo número da loja (/pedir/7). O link com o nome da loja (/deposito-mg) abre o mesmo cardápio.
export default function PedirPage() {
  const params = useParams();
  return <CardapioParaPedir empresaId={Number(params.empresaId)} />;
}
