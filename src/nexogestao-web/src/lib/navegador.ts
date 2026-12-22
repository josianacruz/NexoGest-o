// Diz se o navegador usa o motor do Safari: todo navegador de iPhone e iPad (até o Chrome de lá) e o Safari do Mac.
// Esse motor tem um defeito conhecido ao transformar a arte em imagem: na primeira vez, as fotos dentro dela
// ainda não foram "pintadas" e saem como um quadro vazio. Por isso a gente "aquece" antes de gerar de verdade.
export function ehMotorSafari(ua: string): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android|Firefox|FxiOS/i.test(ua);
}
