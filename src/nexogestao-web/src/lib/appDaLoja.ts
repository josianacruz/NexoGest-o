// "App" de cada loja: o link com o nome da loja (site/deposito-mg) pode ser instalado na tela do celular, com o nome,
// a inicial e a cor da loja. Aqui ficam só as contas (sem tela), para os testes.

export const LINK_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// "deposito-mg" -> "Deposito Mg" (quando a API está dormindo e não deu para ler o nome da loja).
export function nomePeloLink(link: string): string {
  return link
    .split("-")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export const corDoApp = (cor: string | null | undefined) => (cor && /^#[0-9a-fA-F]{6}$/.test(cor) ? cor.toLowerCase() : "#111827");

// A inicial que vai no ícone: uma letra ou número, sem acento; senão, "🛍".
export function inicialDoApp(nome: string): string {
  const letra = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[A-Za-z0-9]/)?.[0];
  return letra ? letra.toUpperCase() : "🛍";
}

export function manifestoDaLoja(link: string, nome: string, cor: string | null | undefined) {
  const c = corDoApp(cor);
  const inicial = inicialDoApp(nome);
  const icone = (tam: number) => `/loja/${link}/icone?t=${tam}&l=${encodeURIComponent(inicial)}&c=${encodeURIComponent(c.slice(1))}`;
  const curto = nome.length > 12 ? nome.slice(0, 12).trim() : nome;
  return {
    id: `/${link}`,
    name: nome.slice(0, 45),
    short_name: curto,
    description: `Peça na ${nome.slice(0, 45)} pelo celular`,
    start_url: `/${link}`,
    scope: `/${link}`,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: c,
    icons: [
      { src: icone(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
