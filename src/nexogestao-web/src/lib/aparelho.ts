// Selo de "aparelho confiável" (auditoria de segurança, etapa 2): depois do código por e-mail, este celular ou
// computador fica conhecido por 30 dias e entra só com a senha. Não é senha nem sessão: sozinho, não entra em nada.
// Fica guardado mesmo depois de "Sair", para não pedir código toda vez no aparelho de sempre.
export const CHAVE_APARELHO = "nexo_aparelho";

export function seloDoAparelho(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(CHAVE_APARELHO);
  } catch {
    return null;
  }
}

export function guardarSeloDoAparelho(selo: string | null | undefined): void {
  if (!selo || typeof window === "undefined") return;
  try {
    localStorage.setItem(CHAVE_APARELHO, selo);
  } catch {
    /* sem armazenamento: vai pedir o código de novo da próxima vez */
  }
}

// O código digitado: só os números (o e-mail mostra "123 456"). Código de recuperação (letras) passa como está.
export function limparCodigo(texto: string): string {
  const t = texto.trim();
  return /[a-z]/i.test(t) ? t.toLowerCase().replace(/[^a-z0-9-]/g, "") : t.replace(/\D/g, "").slice(0, 6);
}

export type RespostaDoLogin =
  | { token: string; refreshToken: string; aparelho?: string | null; precisaLigarAutenticador?: boolean }
  | { etapa: "email"; desafio: string; email: string; motivo?: "aparelho" | "cidade" }
  | { etapa: "app"; desafio: string };

export function pedeCodigo(r: RespostaDoLogin): r is Extract<RespostaDoLogin, { etapa: string }> {
  return "etapa" in r && typeof r.etapa === "string";
}
