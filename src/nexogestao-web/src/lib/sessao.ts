// Mantém a pessoa logada em segundo plano: o access token dura pouco (ver Jwt:ExpiresInMinutes no
// backend), então qualquer chamada autenticada que volte 401 tenta renovar com o refresh token
// (de longa duração) e repete a chamada original — sem recarregar a tela e sem pedir senha de novo.
// Só quando o refresh também falha (token revogado ou expirado de verdade, ex.: semanas sem abrir o
// app) é que a sessão é encerrada e a pessoa volta pro login.
import { API_URL, acordarEmSegundoPlano, garantirServidorAcordado, marcarServidorAcordado, precisaServidorAcordado } from "./api";
import { CHAVE_TOKEN, CHAVE_REFRESH_TOKEN, obterRefreshToken, salvarSessao } from "./auth";

type ResultadoDaRenovacao = { token: string } | "expirada" | "temporaria";

let renovacaoEmAndamento: Promise<ResultadoDaRenovacao> | null = null;
let jaRedirecionou = false;
// Refresh token que o servidor recusou de verdade. Se o aparelho já guardou um mais novo
// (outra aba/contexto renovou no meio), a sessão nova NÃO pode ser apagada por essa recusa.
let refreshQueExpirou: string | null = null;

// Só 400/401/403 dizem que a sessão acabou de verdade. Rede oscilando, servidor acordando
// (502/503/504) ou limite de tentativas (429) são passageiros: a sessão salva fica no aparelho
// e a próxima abertura tenta renovar de novo, sem pedir a senha outra vez.
export function renovacaoExpirouDeVerdade(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

async function tentarRenovar(refreshToken: string): Promise<ResultadoDaRenovacao> {
  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      if (!renovacaoExpirouDeVerdade(res.status)) return "temporaria";
      refreshQueExpirou = refreshToken;
      return "expirada";
    }

    const dados = await res.json();
    if (!dados?.token || !dados?.refreshToken) return "temporaria";
    // Renova no mesmo lugar onde a sessão estava: quem desmarcou "Manter conectado" não passa a
    // ficar salvo no aparelho só porque a sessão se renovou.
    salvarSessao(dados.token, dados.refreshToken, localStorage.getItem(CHAVE_REFRESH_TOKEN) !== null);
    return { token: dados.token as string };
  } catch {
    return "temporaria";
  }
}

// O servidor troca (rotaciona) o refresh token a cada renovação: o antigo nunca mais vale.
// No iPhone, ficar sem mexer e voltar pode disparar renovações de mais de uma aba/contexto
// com o mesmo token antigo — a segunda volta 401 e, sem este cuidado, apagava até a sessão
// nova que a primeira tinha acabado de salvar, pedindo a senha de novo com "Manter conectado"
// marcado. Por isso: trava entre abas quando o navegador oferece, e recusa com token antigo
// tenta de novo com o token que estiver salvo agora antes de desistir.
async function renovarToken(): Promise<ResultadoDaRenovacao> {
  const executar = async (): Promise<ResultadoDaRenovacao> => {
    const usado = obterRefreshToken();
    if (!usado) return "expirada";
    let resultado = await tentarRenovar(usado);
    if (resultado === "expirada") {
      let atual = obterRefreshToken();
      if (!atual || atual === usado) {
        // Outra aba pode ainda estar terminando de renovar: espera um instante e relê.
        await new Promise((r) => setTimeout(r, 800));
        atual = obterRefreshToken();
      }
      if (atual && atual !== usado) resultado = await tentarRenovar(atual);
    }
    return resultado;
  };

  try {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request("nexo-renovar-sessao", executar);
    }
  } catch {
    /* sem trava entre abas: segue com a nova tentativa acima */
  }
  return executar();
}

function obterAutorizacao(init: RequestInit | undefined): string | null {
  const h = init?.headers;
  if (!h) return null;
  if (h instanceof Headers) return h.get("Authorization");
  if (Array.isArray(h)) return h.find(([k]) => k.toLowerCase() === "authorization")?.[1] ?? null;
  const chave = Object.keys(h).find((k) => k.toLowerCase() === "authorization");
  return chave ? (h as Record<string, string>)[chave] : null;
}

function comNovaAutorizacao(init: RequestInit | undefined, token: string): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

function sessaoExpirou(): void {
  // Se já existe um refresh token mais novo salvo (outra aba renovou), ele é a sessão válida:
  // não apaga nem volta pro login por causa da recusa do token antigo.
  const atual = obterRefreshToken();
  if (atual && refreshQueExpirou && atual !== refreshQueExpirou) return;
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_REFRESH_TOKEN);
  sessionStorage.removeItem(CHAVE_TOKEN);
  sessionStorage.removeItem(CHAVE_REFRESH_TOKEN);
  if (jaRedirecionou || typeof window === "undefined") return;
  jaRedirecionou = true;
  if (!window.location.pathname.startsWith("/login")) {
    window.location.assign("/login");
  }
}

// Chamado uma única vez (na raiz do app) para ligar a renovação automática em toda chamada à API,
// mesmo nas telas que montam o cabeçalho Authorization "na mão" em vez de usar um client central.
export function configurarRenovacaoDeSessao(): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __nexoSessaoConfigurada?: boolean };
  if (w.__nexoSessaoConfigurada) return;
  w.__nexoSessaoConfigurada = true;

  const fetchOriginal = window.fetch.bind(window);

  window.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    // Guarda uma cópia intacta para poder repetir a chamada depois de renovar o token — uma vez
    // consumido pelo fetch, o corpo de um Request/stream não pode ser lido de novo.
    const copiaParaRetentativa = entrada instanceof Request ? entrada.clone() : null;
    const url = entrada instanceof Request ? entrada.url : entrada.toString();

    // Servidor dormindo (plano grátis do Render): espera ele acordar antes da chamada, com a faixa
    // "Acordando o sistema", em vez de a tela falhar e parecer que a internet caiu.
    const daApi = precisaServidorAcordado(url);
    if (daApi) await garantirServidorAcordado(fetchOriginal);

    let resposta: Response;
    try {
      resposta = await fetchOriginal(entrada, init);
    } catch (e) {
      if (daApi && !(e instanceof DOMException && e.name === "AbortError")) acordarEmSegundoPlano(fetchOriginal);
      throw e;
    }
    if (daApi && ![502, 503, 504].includes(resposta.status)) marcarServidorAcordado();

    const chamouAutenticado = url.startsWith(API_URL) && !url.startsWith(`${API_URL}/api/auth/`);
    const tinhaAutorizacao = entrada instanceof Request ? entrada.headers.get("Authorization") : obterAutorizacao(init);

    if (resposta.status !== 401 || !chamouAutenticado || !tinhaAutorizacao) {
      return resposta;
    }

    if (!renovacaoEmAndamento) {
      renovacaoEmAndamento = renovarToken().finally(() => {
        renovacaoEmAndamento = null;
      });
    }
    const renovacao = await renovacaoEmAndamento;

    if (renovacao === "expirada") {
      sessaoExpirou();
      return resposta;
    }
    // Falha passageira (servidor acordando, rede): mantém a sessão salva neste aparelho.
    if (renovacao === "temporaria") return resposta;
    const novoToken = renovacao.token;

    if (copiaParaRetentativa) {
      copiaParaRetentativa.headers.set("Authorization", `Bearer ${novoToken}`);
      return fetchOriginal(copiaParaRetentativa);
    }
    return fetchOriginal(entrada, comNovaAutorizacao(init, novoToken));
  };
}
