import { API_URL, apiFetch } from "./api";

// Lista "minhas empresas" (/api/empresas/minhas) pedida UMA vez e reaproveitada.
// Antes, cada tela pedia de novo a mesma lista que o menu já tinha carregado: duas idas ao servidor a cada tela
// (e com o Render grátis acordando, cada ida a mais pesa). Agora a primeira busca fica guardada por 30 segundos
// e quem pedir nesse tempo recebe uma cópia da mesma resposta, sem sair outra requisição.
const VALIDADE_MS = 30_000;
let guardada: { token: string; quando: number; resposta: Promise<Response> } | null = null;

export function buscarMinhasEmpresas(token: string): Promise<Response> {
  const agora = Date.now();
  if (!guardada || guardada.token !== token || agora - guardada.quando > VALIDADE_MS) {
    const resposta = apiFetch(`${API_URL}/api/empresas/minhas`, { headers: { Authorization: `Bearer ${token}` } });
    guardada = { token, quando: agora, resposta };
    // Erro (sem internet, 401, servidor caiu) não fica guardado: a próxima tela tenta de novo.
    resposta.then((r) => { if (!r.ok) guardada = null; }, () => { guardada = null; });
  }
  // Cada tela lê a sua cópia (o corpo de uma resposta só pode ser lido uma vez).
  return guardada.resposta.then((r) => r.clone());
}

// Depois de mudar nome, nicho, tipo de negócio ou módulos, a próxima tela busca a lista nova.
export function esquecerMinhasEmpresas() {
  guardada = null;
}
