// Pix da loja na hora de receber: monta o "Pix copia e cola" (o texto que vira o QR Code) com a chave da loja e o valor.
// É o Pix estático do Banco Central (BR Code): o dinheiro cai direto na conta da loja, sem taxa e sem empresa no meio.
// A chave chega já conferida pelo servidor (Configurações > Pix da loja). Faz o mesmo que PixCopiaECola.cs:
// o teste testes/pix.test.mjs e o PixDaLojaTests.cs comparam o mesmo exemplo para os dois não ficarem diferentes.

export type TipoChavePix = "Cpf" | "Cnpj" | "Celular" | "Email" | "Aleatoria";

export const NOMES_DAS_CHAVES: Record<TipoChavePix, string> = {
  Celular: "Celular",
  Cpf: "CPF",
  Cnpj: "CNPJ",
  Email: "E-mail",
  Aleatoria: "Chave aleatória",
};

export interface PixDaLoja {
  temPix: boolean;
  tipoChavePix: TipoChavePix | null;
  chavePix: string | null;
  nomeRecebedor: string | null;
  cidadeRecebedor: string | null;
}

const campo = (id: string, valor: string) => {
  if (valor.length > 99) throw new Error("Campo do Pix grande demais.");
  return id + String(valor.length).padStart(2, "0") + valor;
};

// Nome e cidade no QR: sem acento, em maiúsculas e no tamanho máximo do padrão.
export function limparTexto(texto: string, maximo: number): string {
  const limpo = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean)
    .join(" ");
  return limpo.length > maximo ? limpo.slice(0, maximo).trimEnd() : limpo;
}

// CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o padrão do Pix.
export function crc16(dados: string): string {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(dados)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// Centavos certos (85.5 → "85.50"), sem erro de conta com vírgula do JavaScript.
const valorEmTexto = (valor: number) => (Math.round(valor * 100) / 100).toFixed(2);

// O código do Pix com o valor, ou nulo se a loja não tem Pix ou o valor não serve.
export function gerarPix(pix: PixDaLoja | null, valor: number, identificador: string): string | null {
  if (!pix?.temPix || !pix.chavePix || !pix.nomeRecebedor || !pix.cidadeRecebedor) return null;
  if (!Number.isFinite(valor) || valor <= 0) return null;
  let txid = identificador.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 25);
  if (!txid) txid = "***";
  const texto =
    campo("00", "01") +
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", pix.chavePix)) +
    campo("52", "0000") +
    campo("53", "986") +
    campo("54", valorEmTexto(valor)) +
    campo("58", "BR") +
    campo("59", limparTexto(pix.nomeRecebedor, 25)) +
    campo("60", limparTexto(pix.cidadeRecebedor, 15)) +
    campo("62", campo("05", txid)) +
    "6304";
  return texto + crc16(texto);
}

// Junta o Pix no fim da mensagem de cobrança do WhatsApp: o cliente copia e paga no app do banco.
export function mensagemComPix(mensagem: string, copiaECola: string | null, recebedor: string | null): string {
  if (!copiaECola) return mensagem;
  const quem = recebedor ? ` (em nome de ${recebedor})` : "";
  return `${mensagem}\n\nPara pagar por Pix${quem}, copie o código abaixo e cole no app do banco, em Pix copia e cola:\n\n${copiaECola}`;
}
