// Regras da senha (as mesmas que o servidor exige, ver RegraDeSenha.cs): mostra na tela o que ainda falta, antes de enviar.
// 10 ou mais caracteres, de qualquer tipo (uma frase serve), sem o próprio e-mail. Senhas muito comuns o servidor recusa.
export const SENHA_MINIMO = 10;
export const DICA_DA_SENHA = "Pelo menos 10 caracteres. Pode ser uma frase, como: cafe com bolo na varanda.";

export function oQueFaltaNaSenha(senha: string, email?: string): string[] {
  const falta: string[] = [];
  if (senha.length < SENHA_MINIMO) falta.push(`${SENHA_MINIMO} ou mais caracteres`);
  const usuario = (email ?? "").split("@")[0].trim().toLowerCase();
  if (usuario.length >= 4 && senha.toLowerCase().includes(usuario)) falta.push("tirar o seu e-mail da senha");
  return falta;
}

// O código do link do e-mail, tirado do endereço da página (?codigo=...).
export function codigoDoEndereco(busca: string): string | null {
  const codigo = new URLSearchParams(busca).get("codigo");
  return codigo && codigo.trim().length > 10 ? codigo.trim() : null;
}
