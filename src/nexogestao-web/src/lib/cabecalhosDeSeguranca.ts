// Proteções que o navegador aplica em todas as páginas do site (auditoria de segurança, achado A4).
//
// O que já vale de verdade:
//  - ninguém consegue abrir o site dentro de outro site (moldura escondida para enganar o clique);
//  - o navegador não "adivinha" o tipo de um arquivo;
//  - o endereço completo da página não vai para outros sites;
//  - câmera só para o próprio site (leitor de código de barras); microfone, localização e pagamento desligados;
//  - só HTTPS (HSTS).
//
// A política de conteúdo completa (CSP) entra primeiro em modo "só avisar" (Report-Only): o navegador mostra no console
// o que ela bloquearia, sem bloquear nada. Depois de conferir que nenhuma tela reclama, ela passa a valer.
// Uma parte da CSP que não tem como quebrar tela já vale agora: moldura, <base>, plugins e para onde os formulários vão.

export type Cabecalho = { key: string; value: string };

function origemDe(endereco: string | undefined): string | null {
  if (!endereco) return null;
  try {
    return new URL(endereco).origin;
  } catch {
    return null;
  }
}

export function politicaDeConteudo(apiUrl: string | undefined): string {
  const api = origemDe(apiUrl);
  const conectar = ["'self'", api, "https://world.openfoodfacts.org", "https://viacep.com.br", "https://brasilapi.com.br"].filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    // O Next põe scripts pequenos direto na página (tema claro/escuro, dados da rota). Sem nonce, precisa de 'unsafe-inline'.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    // Fotos de produto podem ser endereço https; as artes do Story usam data: e blob:.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${conectar}`,
    "media-src 'self' blob:",
    // Mapa grátis do OpenStreetMap onde a loja vê o motoboy (sem chave paga).
    "frame-src https://www.openstreetmap.org",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

// Só as diretivas que não mexem em script, estilo, imagem nem conexão: podem valer desde já.
export const POLITICA_QUE_JA_VALE = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

export function cabecalhosDeSeguranca(apiUrl: string | undefined): Cabecalho[] {
  return [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=()" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Content-Security-Policy", value: POLITICA_QUE_JA_VALE },
    { key: "Content-Security-Policy-Report-Only", value: politicaDeConteudo(apiUrl) },
  ];
}
