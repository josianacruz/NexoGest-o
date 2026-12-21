import type { Metadata } from "next";
import LandingPage from "./_landing/LandingPage";

// Título e descrição que aparecem no Google e na prévia do link quando ele é mandado no WhatsApp.
const TITULO = "NexoGestão: agenda, clientes e divulgação no celular";
const DESCRICAO =
  "Para salões e pequenos negócios: a cliente marca pelo seu link, você responde pelo WhatsApp com a mensagem pronta e cria a arte da promoção. Teste grátis.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  openGraph: { title: TITULO, description: DESCRICAO, type: "website", locale: "pt_BR", siteName: "NexoGestão" },
};

// A página inicial é desenhada no servidor e aparece na hora. Quem já tem login salvo neste aparelho vai direto para o
// Início: o script roda antes de a página aparecer, sem esperar o React carregar.
const IR_PARA_INICIO_SE_LOGADO = `try{if(localStorage.getItem("nexo_token"))location.replace("/inicio")}catch(e){}`;

export default function Home() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: IR_PARA_INICIO_SE_LOGADO }} />
      <LandingPage />
    </>
  );
}
