// Deriva um nome de exibição pra saudação a partir do e-mail de quem logou
// (não temos um campo "nome da pessoa" no backend) — 100% dinâmico, nunca
// fixo: cada usuário vê o próprio nome, tirado do token JWT já salvo no login.

import { API_URL } from "./api";

export const CHAVE_TOKEN = "nexo_token";
export const CHAVE_REFRESH_TOKEN = "nexo_refresh_token";
export const CHAVE_SAIU = "nexo_saiu_mantendo_login";

function ler(chave: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(chave) ?? sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function obterToken(): string | null {
  return ler(CHAVE_TOKEN);
}

export function obterRefreshToken(): string | null {
  return ler(CHAVE_REFRESH_TOKEN);
}

// Chamado só no login: o access token dura pouco (ver Jwt:ExpiresInMinutes), o refresh token é o que
// mantém a sessão viva por semanas sem pedir email/senha de novo (ver configurarRenovacaoDeSessao).
// "Manter conectado" marcado: a sessão fica neste aparelho (localStorage) e fechar/abrir não pede
// a senha. Desmarcado: fica só enquanto o sistema está aberto (sessionStorage). A senha em si
// nunca é guardada pelo sistema — e nem todo celular oferece guardar a senha (no iPhone, por
// exemplo, esse aviso pode simplesmente não aparecer), por isso nada aqui promete esse aviso.
export function salvarSessao(token: string, refreshToken: string, manterConectado = true): void {
  const onde = manterConectado ? localStorage : sessionStorage;
  const outro = manterConectado ? sessionStorage : localStorage;
  outro.removeItem(CHAVE_TOKEN);
  outro.removeItem(CHAVE_REFRESH_TOKEN);
  onde.setItem(CHAVE_TOKEN, token);
  onde.setItem(CHAVE_REFRESH_TOKEN, refreshToken);
  localStorage.removeItem(CHAVE_SAIU);
  sessionStorage.removeItem(CHAVE_SAIU);
}

// Sair NÃO apaga o login salvo neste aparelho: só marca que a pessoa saiu, e a tela de login
// oferece "Entrar de novo" sem digitar a senha (a sessão salva se renova sozinha). A senha em si
// nunca é guardada — quem fica salvo é o refresh token, no mesmo lugar onde já estava
// (aparelho se "Manter conectado" estava marcado; só nesta aba, se estava desmarcado).
// Para apagar de verdade (trocar de conta), a tela de login usa encerrarSessao().
export function sairMantendoLogin(): void {
  try {
    const onde = localStorage.getItem(CHAVE_REFRESH_TOKEN) ? localStorage : sessionStorage;
    onde.setItem(CHAVE_SAIU, "1");
  } catch {
    /* sem armazenamento: sair só volta pra tela de login */
  }
}

export function saiuMantendoLogin(): boolean {
  return ler(CHAVE_SAIU) === "1" && obterRefreshToken() !== null;
}

export function voltarSemSenha(): void {
  try {
    localStorage.removeItem(CHAVE_SAIU);
    sessionStorage.removeItem(CHAVE_SAIU);
  } catch {
    /* ignora */
  }
}

// Encerramento explícito ("Sair"): revoga o refresh token no servidor (melhor esforço — se a rede
// falhar, a sessão local é limpa do mesmo jeito) e limpa os dois tokens deste aparelho.
export function encerrarSessao(): void {
  const refreshToken = obterRefreshToken();
  if (refreshToken) {
    fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => {
      /* sessão local é limpa mesmo se o servidor não responder */
    });
  }
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_REFRESH_TOKEN);
  localStorage.removeItem(CHAVE_SAIU);
  sessionStorage.removeItem(CHAVE_TOKEN);
  sessionStorage.removeItem(CHAVE_REFRESH_TOKEN);
  sessionStorage.removeItem(CHAVE_SAIU);
}

function decodificarEmailDoToken(token: string): string | null {
  try {
    const payloadBase64 = token.split(".")[1];
    const payloadJson = decodeURIComponent(
      atob(payloadBase64.replace(/-/g, "+").replace(/_/g, "/"))
        .split("")
        .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    );
    const payload = JSON.parse(payloadJson);
    return payload.email ?? payload["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"] ?? null;
  } catch {
    return null;
  }
}

export function obterNomeDoUsuario(): string | null {
  const token = obterToken();
  if (!token) return null;

  const email = decodificarEmailDoToken(token);
  if (!email) return null;

  const parteLocal = email.split("@")[0];
  const primeiroNome = parteLocal.split(/[._-]/)[0];
  if (!primeiroNome) return null;

  return primeiroNome.charAt(0).toUpperCase() + primeiroNome.slice(1).toLowerCase();
}
