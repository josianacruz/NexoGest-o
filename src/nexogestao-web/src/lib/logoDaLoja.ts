// A logo escolhida fica guardada no aparelho (só o número da foto da biblioteca), e todas as artes usam a mesma:
// escolheu uma vez no Cardápio, ela já aparece na Promoção.
export const chaveDoLogo = (empresaId: number) => `nexo_logo_${empresaId}`;

export function lerIdDoLogo(valor: string | null): number | null {
  const n = Number(valor);
  return valor && Number.isInteger(n) && n > 0 ? n : null;
}
