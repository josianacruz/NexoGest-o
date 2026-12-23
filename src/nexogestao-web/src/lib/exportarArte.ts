import { baixarBlob } from "./pdfCardapio";
import { ehMotorSafari } from "./navegador";
import { caixaNaImagem, recorteCover } from "./desenhoDeFoto";

// Converte uma arte (elemento da tela) em PNG na largura exata pedida — ex.: Story 360x640 na tela vira 1080x1920.
// A conta é feita pelo "pixelRatio": largura final ÷ largura do elemento. Tudo acontece no navegador (nada vai ao servidor).

function paraDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.onerror = () => falha(l.error);
    l.readAsDataURL(blob);
  });
}

// A biblioteca de imagem, sozinha, copia TODAS as fontes da página para dentro da arte (em telas com muitas fontes
// isso levava dezenas de segundos). Aqui o CSS é montado uma vez só, apenas com as duas fontes das artes
// (Playfair Display, Jost e a cursiva Dancing Script) e só o subconjunto de letras do português, e fica guardado para as próximas.
let cssDasFontes: Promise<string> | null = null;

async function lerCssDasFontes(): Promise<string> {
  const pedacos: string[] = [];
  const vistos = new Set<string>();
  for (const folha of Array.from(document.styleSheets)) {
    let regras: CSSRuleList;
    try {
      regras = folha.cssRules;
    } catch {
      continue; // folha de outro endereço, sem permissão de leitura
    }
    for (const regra of Array.from(regras)) {
      if (!(regra instanceof CSSFontFaceRule)) continue;
      const familia = regra.style.getPropertyValue("font-family").replace(/["']/g, "").trim();
      if (!/playfair|jost|dancing/i.test(familia)) continue;
      const faixa = regra.style.getPropertyValue("unicode-range");
      if (faixa && !/U\+0+-0*FF/i.test(faixa)) continue; // só o subconjunto "latin" (letras do português): "U+0-FF"
      const bruta = regra.style.getPropertyValue("src").match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      if (!bruta) continue;
      // o endereço da fonte vem relativo à folha de estilo ("../media/…"), então se resolve a partir dela
      const origem = new URL(bruta, folha.href ?? window.location.href).href;
      if (vistos.has(origem)) continue;
      vistos.add(origem);
      try {
        const res = await fetch(origem);
        const dados = await paraDataUrl(await res.blob());
        pedacos.push(
          `@font-face{font-family:'${familia}';font-style:${regra.style.getPropertyValue("font-style") || "normal"};font-weight:${regra.style.getPropertyValue("font-weight") || "400"};src:url(${dados}) format('woff2');${faixa ? `unicode-range:${faixa};` : ""}}`
        );
      } catch {
        /* sem essa fonte, a arte usa a reserva (Georgia/Arial) */
      }
    }
  }
  return pedacos.join("\n");
}

// Monta o CSS das fontes. Antes de ler, pede ao navegador que carregue as duas fontes (isso também garante que a arte
// será "fotografada" com a letra certa) e, se as regras ainda não apareceram, tenta de novo por alguns instantes.
// Resultado vazio nunca fica guardado: a próxima geração tenta outra vez.
function montarCssDasFontes(): Promise<string> {
  if (cssDasFontes) return cssDasFontes;
  const trabalho = (async () => {
    await Promise.allSettled([document.fonts.load('600 20px "Playfair Display"'), document.fonts.load('400 14px "Jost"'), document.fonts.load('700 20px "Dancing Script"')]);
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const css = await lerCssDasFontes();
      if (css) return css;
      await new Promise((r) => setTimeout(r, 150));
    }
    return "";
  })();
  cssDasFontes = trabalho;
  trabalho.then((css) => {
    if (!css) cssDasFontes = null;
  });
  return trabalho;
}

// Pode ser chamada quando a tela abre, para a primeira imagem sair sem espera.
export function prepararFontesDasArtes() {
  void montarCssDasFontes();
}

function esperarFoto(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
  return new Promise((ok) => {
    const fim = () => ok();
    img.addEventListener("load", fim, { once: true });
    img.addEventListener("error", fim, { once: true });
    setTimeout(fim, 5000);
  });
}

// Fotos marcadas com data-foto-desenhada (Story e promoção de produto) NÃO passam pela biblioteca de imagem:
// o Safari do iPhone muitas vezes entrega a arte sem a foto quando ela vai por dentro do desenho. Então a arte é
// gerada sem a foto e a foto é pintada por cima, direto no quadro final, no lugar exato e com os cantos arredondados.
function pintarFoto(ctx: CanvasRenderingContext2D, img: HTMLImageElement, no: HTMLElement, razao: number) {
  const caixa = caixaNaImagem(no.getBoundingClientRect(), img.getBoundingClientRect(), no.offsetWidth, razao);
  const raio = (Number(img.dataset.raio) || 0) * razao;
  const { sx, sy, sw, sh } = recorteCover(img.naturalWidth, img.naturalHeight, caixa.w, caixa.h);
  ctx.save();
  ctx.beginPath();
  if (raio > 0 && typeof ctx.roundRect === "function") ctx.roundRect(caixa.x, caixa.y, caixa.w, caixa.h, raio);
  else ctx.rect(caixa.x, caixa.y, caixa.w, caixa.h);
  ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, caixa.x, caixa.y, caixa.w, caixa.h);
  ctx.restore();
}

function quadroParaBlob(quadro: HTMLCanvasElement, tipo: string): Promise<Blob | null> {
  return new Promise((ok) => quadro.toBlob((b) => ok(b), tipo, 0.9));
}

// "jpeg" deixa o arquivo bem menor (uns 300 KB em vez de quase 2 MB) e é o que o Story e o Status usam.
export async function artePng(no: HTMLElement, larguraFinal: number, formato: "png" | "jpeg" = "png"): Promise<Blob> {
  const { toCanvas } = await import("html-to-image");
  const tipo = formato === "jpeg" ? "image/jpeg" : "image/png";
  const razao = larguraFinal / no.offsetWidth;
  // Aguarda as fontes do site carregarem antes de "fotografar", senão a arte sai com a letra padrão.
  if (document.fonts?.ready) await document.fonts.ready;
  const fontEmbedCSS = await montarCssDasFontes();
  // Espera cada foto da arte terminar de carregar (senão ela sai em branco na imagem).
  const fotos = Array.from(no.querySelectorAll("img"));
  await Promise.all(fotos.map(esperarFoto));
  const opcoes = { ...(fontEmbedCSS ? { fontEmbedCSS } : {}), backgroundColor: "#FAF7F4" };
  const pintadas = fotos.filter((f) => f.hasAttribute("data-foto-desenhada") && f.naturalWidth > 0);
  // O que fica por cima da foto (ex.: o selo "-20%") também sai do desenho e é pintado depois dela; senão a foto,
  // pintada por último, cobria o selo.
  const porCima = Array.from(no.querySelectorAll<HTMLElement>("[data-por-cima-da-foto]"));
  const outras = fotos.filter((f) => !pintadas.includes(f));

  // iPhone/Safari: as fotos que vão por dentro do desenho às vezes saem em branco nas primeiras vezes. Aquece antes.
  const aquecer = async () => {
    if (outras.length && typeof navigator !== "undefined" && ehMotorSafari(navigator.userAgent)) {
      for (let i = 0; i < 2; i++) await toCanvas(no, { ...opcoes, pixelRatio: 1 }).catch(() => null);
    }
  };

  if (pintadas.length) {
    try {
      await aquecer();
      const quadro = await toCanvas(no, {
        ...opcoes,
        pixelRatio: razao,
        filter: (n: HTMLElement) => !(n instanceof HTMLImageElement && pintadas.includes(n)) && !porCima.includes(n),
      });
      const ctx = quadro.getContext("2d");
      if (ctx) {
        for (const img of pintadas) pintarFoto(ctx, img, no, razao);
        for (const el of porCima) {
          // Desenhado sozinho, sem fundo e fora da posição "absolute" (senão sairia deslocado e em branco).
          const camada = await toCanvas(el, {
            ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
            pixelRatio: razao,
            style: { position: "static", top: "auto", right: "auto", left: "auto", bottom: "auto", margin: "0" },
          });
          const caixa = caixaNaImagem(no.getBoundingClientRect(), el.getBoundingClientRect(), no.offsetWidth, razao);
          ctx.drawImage(camada, caixa.x, caixa.y, caixa.w, caixa.h);
        }
        const blob = await quadroParaBlob(quadro, tipo);
        if (blob) return blob;
      }
    } catch {
      /* foto de outro endereço que o navegador não deixa pintar: cai no jeito de antes */
    }
  }

  await aquecer();
  const quadro = await toCanvas(no, { ...opcoes, pixelRatio: razao });
  const blob = await quadroParaBlob(quadro, tipo);
  if (!blob) throw new Error("Não consegui gerar a imagem. Tente de novo.");
  return blob;
}

const extensao = (blob: Blob) => (blob.type === "image/jpeg" ? "jpg" : "png");
const comExtensao = (nome: string, blob: Blob) => `${nome.replace(/\.(png|jpe?g)$/i, "")}.${extensao(blob)}`;

export const baixarPng = (blob: Blob, nome: string) => baixarBlob(blob, comExtensao(nome, blob));

// Em celulares com compartilhamento nativo, abre a lista de apps (Instagram, WhatsApp…) com a imagem pronta.
export function podeCompartilharImagem(blob: Blob, nome: string) {
  try {
    const arquivo = new File([blob], comExtensao(nome, blob), { type: blob.type || "image/png" });
    return typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [arquivo] });
  } catch {
    return false;
  }
}

export async function compartilharImagem(blob: Blob, nome: string, texto?: string) {
  const arquivo = new File([blob], comExtensao(nome, blob), { type: blob.type || "image/png" });
  await navigator.share({ files: [arquivo], ...(texto ? { text: texto } : {}) });
}

// "Baixar imagem": no iPhone/iPad, baixar abre uma tela de arquivo em vez de ir para as Fotos. Lá, o caminho certo é a
// lista de compartilhar só com a imagem, onde aparece "Salvar Imagem". Nos outros aparelhos, baixa o arquivo.
// Devolve true quando abriu a lista (a pessoa escolhe "Salvar Imagem").
export async function salvarImagem(blob: Blob, nome: string): Promise<boolean> {
  const ehIphone = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (ehIphone && podeCompartilharImagem(blob, nome)) {
    await compartilharImagem(blob, nome);
    return true;
  }
  baixarPng(blob, nome);
  return false;
}
