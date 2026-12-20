// Texto que a cliente vê depois de tocar em "Ver se já responderam", para o botão nunca parecer parado.
export function avisoDaVerificacao(status: string): string | null {
  if (status === "AguardandoAvaliacao") return "Ainda não responderam. Esta página confere sozinha a cada minuto, ou você pode voltar aqui mais tarde.";
  return null;
}
