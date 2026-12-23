export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5104";

export const MODULO_INDISPONIVEL_MSG =
  "Este módulo não está disponível para a sua empresa. Fale com quem administra sua conta se acha que isso é um engano.";

/**
 * true se alguma das respostas veio 403 — o backend nega assim quando o
 * módulo daquela API está desabilitado para a empresa (ver ModulosEmpresa).
 * Usar antes de chamar `.json()` nessas respostas, que vêm sem corpo.
 */
export function moduloIndisponivel(...respostas: Response[]): boolean {
  return respostas.some((r) => r.status === 403);
}

// ---------------------------------------------------------------------------------------------------------
// Chamadas à API pensadas para celular (internet oscilando, servidor acordando):
//  - o servidor (plano grátis do Render) dorme depois de um tempo sem uso e leva uns 40 segundos para acordar.
//    Antes da primeira chamada depois de um tempo parado, o site "cutuca" o /health e espera ele responder,
//    mostrando "Acordando o sistema, só um instante..." em vez de culpar a internet da pessoa;
//  - limite de tempo: nenhuma tela fica "carregando" para sempre;
//  - leituras (GET) tentam de novo sozinhas se a rede falhar ou o servidor responder 502/503/504;
//  - gravações (POST/PUT/DELETE) NÃO são repetidas sozinhas (para nunca gravar duas vezes): a tela mantém o que a
//    pessoa digitou e ela toca de novo;
//  - "Sem conexão com a internet" só aparece quando o navegador diz que está mesmo sem internet (navigator.onLine).
// ---------------------------------------------------------------------------------------------------------
export type TipoFalhaDeRede = "sem-conexao" | "acordando" | "demora" | "servidor-ocupado";

export class FalhaDeRede extends Error {
  tipo: TipoFalhaDeRede;
  constructor(tipo: TipoFalhaDeRede) {
    super(mensagemDeRede(tipo));
    this.name = "FalhaDeRede";
    this.tipo = tipo;
  }
}

/** Texto de erro, para mostrar perto do botão quando a chamada não deu certo. */
export function mensagemDeRede(tipo: TipoFalhaDeRede): string {
  switch (tipo) {
    case "sem-conexao":
      return "Sem conexão com a internet. O que você digitou continua aqui; confira o sinal e tente de novo.";
    case "acordando":
      return "O sistema está acordando. O que você digitou continua aqui; tente de novo em alguns segundos.";
    case "demora":
      return "O sistema está demorando para responder. O que você digitou continua aqui; toque de novo em alguns segundos.";
    default:
      return "O sistema está se reconectando. O que você digitou continua aqui; tente de novo em alguns segundos.";
  }
}

/** Texto da faixa do topo (AvisoDeConexao). Enquanto o servidor acorda, só pede para aguardar. */
export function textoDaFaixa(tipo: TipoFalhaDeRede): string {
  return tipo === "acordando" ? "Acordando o sistema, só um instante..." : mensagemDeRede(tipo);
}

const estaOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Quando uma chamada não teve resposta nenhuma: sem internet de verdade, ou o servidor acordando. */
export function tipoSemResposta(): TipoFalhaDeRede {
  return estaOffline() ? "sem-conexao" : "acordando";
}

/** Texto para o catch das telas que chamam fetch direto: não culpa a internet se o celular está online. */
export function textoSemResposta(): string {
  return mensagemDeRede(tipoSemResposta());
}

export const EVENTO_REDE = "nexo:rede";
const avisarRede = (ok: boolean, tipo?: TipoFalhaDeRede) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENTO_REDE, { detail: { ok, tipo } }));
};

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- Acordar o servidor ------------------------------------------------------------------------------------
// Ajustáveis só para os testes não precisarem esperar um minuto de verdade.
export const ajustesDeAcordar = {
  sonoMs: 10 * 60_000, // o Render dorme depois de ~15 min sem uso; abaixo disso, considera acordado
  limiteMs: 75_000, // quanto tempo espera o servidor acordar antes de desistir
  tentativaMs: 25_000, // limite de cada "cutucada" no /health
  pausaMs: 2_000, // pausa entre cutucadas
  faixaDepoisDeMs: 1_500, // se responder rápido, nem mostra a faixa
};

let ultimoContato = 0;
let acordando: Promise<boolean> | null = null;

/** Qualquer resposta de verdade do servidor prova que ele está acordado. */
export function marcarServidorAcordado(): void {
  ultimoContato = Date.now();
}

/** Uma chamada ficou sem resposta: na próxima, confere de novo se o servidor está acordado. */
export function esquecerContatoComServidor(): void {
  ultimoContato = 0;
}

/** Só para os testes começarem do zero. */
export function reiniciarEstadoDoServidor(): void {
  ultimoContato = 0;
  acordando = null;
}

/** /health é a própria cutucada: não pode esperar por ela mesma. */
export function precisaServidorAcordado(url: string): boolean {
  return url.startsWith(API_URL) && !url.startsWith(`${API_URL}/health`);
}

/**
 * Espera o servidor responder antes de seguir. Se ele falou há pouco, volta na hora. Várias telas chamando ao mesmo
 * tempo dividem a mesma espera. Devolve false se desistiu (sem internet ou passou do limite); a chamada segue mesmo
 * assim e mostra o erro dela.
 */
export function garantirServidorAcordado(fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  if (Date.now() - ultimoContato < ajustesDeAcordar.sonoMs) return Promise.resolve(true);
  if (estaOffline()) return Promise.resolve(false);
  if (!acordando) {
    acordando = acordar(fetchFn).finally(() => {
      acordando = null;
    });
  }
  return acordando;
}

async function acordar(fetchFn: typeof fetch): Promise<boolean> {
  const inicio = Date.now();
  const faixa = setTimeout(() => avisarRede(false, "acordando"), ajustesDeAcordar.faixaDepoisDeMs);
  try {
    while (Date.now() - inicio < ajustesDeAcordar.limiteMs) {
      if (estaOffline()) return false;
      const controle = new AbortController();
      const relogio = setTimeout(() => controle.abort(), ajustesDeAcordar.tentativaMs);
      try {
        const res = await fetchFn(`${API_URL}/health`, { cache: "no-store", signal: controle.signal });
        if (res.ok) {
          marcarServidorAcordado();
          clearTimeout(faixa);
          avisarRede(true);
          return true;
        }
      } catch {
        // ainda dormindo (ou a rede piscou): tenta de novo
      } finally {
        clearTimeout(relogio);
      }
      await esperar(ajustesDeAcordar.pausaMs);
    }
    if (!estaOffline()) avisarRede(false, "demora"); // desistiu de esperar: não fica dizendo "acordando" para sempre
    return false;
  } finally {
    clearTimeout(faixa);
  }
}

/** Depois de uma chamada sem resposta: mostra "Acordando o sistema" e tira a faixa sozinha quando ele voltar. */
export function acordarEmSegundoPlano(fetchFn?: typeof fetch): void {
  if (estaOffline()) return;
  esquecerContatoComServidor();
  avisarRede(false, "acordando");
  void garantirServidorAcordado(fetchFn);
}

export async function apiFetch(url: string, init: RequestInit = {}, opcoes: { timeoutMs?: number; tentativas?: number } = {}): Promise<Response> {
  const metodo = (init.method ?? "GET").toUpperCase();
  const leitura = metodo === "GET" || metodo === "HEAD";
  const maximo = leitura ? (opcoes.tentativas ?? 3) : 1;
  const limite = opcoes.timeoutMs ?? (leitura ? 20_000 : 30_000);
  let ultima: FalhaDeRede | null = null;

  // Antes de gravar ou ler, garante que o servidor acordou: assim uma gravação não cai no servidor dormindo.
  if (precisaServidorAcordado(url)) await garantirServidorAcordado();

  for (let i = 0; i < maximo; i++) {
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), limite);
    try {
      const res = await fetch(url, { ...init, signal: controle.signal });
      clearTimeout(relogio);
      if ([502, 503, 504].includes(res.status)) {
        // 502/503/504 costuma ser o Render ainda subindo o servidor.
        if (leitura && i < maximo - 1) {
          ultima = new FalhaDeRede("servidor-ocupado");
          esquecerContatoComServidor();
          await garantirServidorAcordado();
          await esperar(500 * (i + 1) ** 2);
          continue;
        }
      } else {
        marcarServidorAcordado();
      }
      avisarRede(true);
      return res;
    } catch (e) {
      clearTimeout(relogio);
      const abortou = e instanceof DOMException && e.name === "AbortError";
      ultima = new FalhaDeRede(abortou ? "demora" : tipoSemResposta());
      if (i < maximo - 1) {
        if (ultima.tipo === "acordando") {
          // Sem resposta e com internet: espera o servidor acordar antes de tentar a leitura de novo.
          esquecerContatoComServidor();
          await garantirServidorAcordado();
        } else {
          await esperar(500 * (i + 1) ** 2);
        }
      }
    }
  }
  const falha = ultima ?? new FalhaDeRede(tipoSemResposta());
  if (falha.tipo === "acordando" || falha.tipo === "demora") acordarEmSegundoPlano();
  else avisarRede(false, falha.tipo);
  throw falha;
}

// Texto para mostrar à pessoa quando uma chamada falhou por qualquer motivo.
export function textoDoErro(e: unknown, padrao: string): string {
  return e instanceof FalhaDeRede ? e.message : padrao;
}
