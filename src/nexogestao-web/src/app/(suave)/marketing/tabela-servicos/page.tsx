import { redirect } from "next/navigation";

// A tabela de serviços agora tem tela própria no menu: Tabela de serviços.
export default function TabelaServicosPage() {
  redirect("/tabela-de-servicos");
}
