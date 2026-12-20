// Regras da senha (as mesmas que o servidor exige): mostra na tela o que ainda falta, antes de enviar.
export function oQueFaltaNaSenha(senha: string): string[] {
  const falta: string[] = [];
  if (senha.length < 6) falta.push("6 ou mais caracteres");
  if (!/[A-Z]/.test(senha)) falta.push("uma letra maiúscula");
  if (!/[a-z]/.test(senha)) falta.push("uma letra minúscula");
  if (!/[0-9]/.test(senha)) falta.push("um número");
  if (!/[^A-Za-z0-9]/.test(senha)) falta.push("um símbolo (ex.: ! @ #)");
  return falta;
}

// O código do link do e-mail, tirado do endereço da página (?codigo=...).
export function codigoDoEndereco(busca: string): string | null {
  const codigo = new URLSearchParams(busca).get("codigo");
  return codigo && codigo.trim().length > 10 ? codigo.trim() : null;
}
