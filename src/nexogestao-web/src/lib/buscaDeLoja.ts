// Busca de loja por nome na Administração: sem ligar para acento nem maiúscula ("salao" acha "Salão da Ju").
// Também acha pelo nome da dona, e-mail ou telefone, para quem lembra só do contato.
const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function combinaComBusca(busca: string, campos: readonly (string | null | undefined)[]): boolean {
  const b = simples(busca);
  if (!b) return true;
  const digitos = busca.replace(/\D/g, "");
  return campos.some((c) => {
    if (!c) return false;
    if (simples(c).includes(b)) return true;
    return digitos.length >= 4 && c.replace(/\D/g, "").includes(digitos);
  });
}
