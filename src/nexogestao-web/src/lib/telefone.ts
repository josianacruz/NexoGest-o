// Telefone do cadastro: obrigatório, com DDD. A mesma regra da API (WhatsAppUtil.Normalizar): 10 ou 11 dígitos,
// ou 12/13 começando com 55, e o DDD nunca começa com 0.
export function telefoneDoCadastro(texto: string): string | null {
  let d = texto.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  else if (!((d.length === 12 || d.length === 13) && d.startsWith("55"))) return null;
  return d[2] >= "1" && d[2] <= "9" ? d : null;
}

// "5516999998888" -> "(16) 99999-8888", para mostrar na tela Administração.
export function mostrarTelefone(numero: string): string {
  const d = numero.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return numero;
}
