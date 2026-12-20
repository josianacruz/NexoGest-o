import { redirect } from "next/navigation";

// O Cardápio de serviços mora na aba Cardápio do menu (junto com o de comidas).
export default function TabelaServicosPage() {
  redirect("/cardapio");
}
