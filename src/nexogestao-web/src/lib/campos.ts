// Regras de campo do site, iguais às da API (Shared/Campos.cs). Os filtros "ao digitar" tiram na hora o que não
// cabe no campo (número em nome de pessoa, letra em telefone), e as funções "erro..." dão a mensagem antes de enviar.

const NAO_CABE_EM_NOME = /[^\p{L}\p{M} .'’-]/gu;

// Nome de pessoa: só letras (com acento), espaço, hífen, apóstrofo e ponto.
export function filtrarNomeDePessoa(texto: string): string {
  return texto.replace(NAO_CABE_EM_NOME, "").replace(/\s{2,}/g, " ").replace(/^[\s.'’-]+/, "").slice(0, 80);
}

export function erroNomeDePessoa(texto: string, rotulo = "o nome"): string | null {
  const t = texto.trim().replace(/\s+/g, " ");
  if (t.length === 0) return `Escreva ${rotulo}.`;
  if (t.length < 2) return `Escreva ${rotulo} completo.`;
  if (!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(t)) return `Escreva ${rotulo} só com letras (pode ter acento, espaço e hífen), sem números nem símbolos.`;
  return null;
}

// Nome de produto, serviço, loja: tira só os símbolos que nunca fazem sentido num nome.
export function filtrarNomeDeItem(texto: string): string {
  return texto.replace(/[<>{}[\]\\^`~=;|]/g, "");
}

export function soDigitos(texto: string): string {
  return texto.replace(/\D/g, "");
}

// Telefone com DDD enquanto digita: "16999998888" -> "(16) 99999-8888". Aceita colar com +55.
export function mascaraTelefone(texto: string): string {
  let d = soDigitos(texto);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// CEP enquanto digita: "14010000" -> "14010-000".
export function mascaraCEP(texto: string): string {
  const d = soDigitos(texto).slice(0, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

export interface PartesDoCep { rua: string; bairro: string; cidadeUf: string; cep: string; }

// Separa a resposta do ViaCEP em rua, bairro, cidade/UF e CEP, para preencher campos separados.
// Devolve null se o CEP não existe.
export function partesDoCep(dados: unknown): PartesDoCep | null {
  if (!dados || typeof dados !== "object") return null;
  const d = dados as Record<string, unknown>;
  if (d.erro) return null;
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const rua = texto(d.logradouro);
  const bairro = texto(d.bairro);
  const cidade = texto(d.localidade);
  const uf = texto(d.uf);
  const cep = mascaraCEP(texto(d.cep));
  if (!cidade && !rua) return null;
  return { rua, bairro, cidadeUf: cidade && uf ? `${cidade}/${uf}` : cidade || uf, cep };
}

// Monta o endereço a partir da resposta do ViaCEP (rua, bairro, cidade/UF e CEP).
export function montarEnderecoDoCep(dados: unknown): string | null {
  const p = partesDoCep(dados);
  if (!p) return null;
  return [p.rua, p.bairro, p.cidadeUf, p.cep ? `CEP ${p.cep}` : ""].filter(Boolean).join(", ");
}

// Resposta da BrasilAPI (a reserva quando o ViaCEP não acha ou não responde), no mesmo formato.
export function partesDoCepBrasilApi(dados: unknown): PartesDoCep | null {
  if (!dados || typeof dados !== "object") return null;
  const d = dados as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return partesDoCep({ logradouro: texto(d.street), bairro: texto(d.neighborhood), localidade: texto(d.city), uf: texto(d.state), cep: texto(d.cep) });
}

// "nao-existe": os serviços responderam que esse CEP não existe (número errado, quase sempre).
// "sem-resposta": nenhum serviço respondeu (internet fraca ou serviço fora do ar).
export type ResultadoDoCep = PartesDoCep | "nao-existe" | "sem-resposta";

async function perguntar(url: string, ler: (d: unknown) => PartesDoCep | null, ms: number): Promise<PartesDoCep | "nao-existe" | null> {
  const parar = new AbortController();
  const relogio = setTimeout(() => parar.abort(), ms);
  try {
    const r = await fetch(url, { signal: parar.signal });
    if (r.status === 404 || r.status === 400) return "nao-existe";
    if (!r.ok) return null;
    return ler(await r.json()) ?? "nao-existe";
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

// Busca o endereço pelo CEP (grátis, sem chave): primeiro no ViaCEP; se ele não achar ou não responder,
// tenta a BrasilAPI (que olha outras bases, inclusive a dos Correios). Quem chama deixa a pessoa escrever à mão.
export async function buscarCep(cep: string): Promise<ResultadoDoCep> {
  const d = soDigitos(cep);
  if (d.length !== 8) return "nao-existe";
  const via = await perguntar(`https://viacep.com.br/ws/${d}/json/`, partesDoCep, 6000);
  if (via && via !== "nao-existe") return via;
  const reserva = await perguntar(`https://brasilapi.com.br/api/cep/v1/${d}`, partesDoCepBrasilApi, 6000);
  if (reserva && reserva !== "nao-existe") return reserva;
  return via === "nao-existe" || reserva === "nao-existe" ? "nao-existe" : "sem-resposta";
}

// Mesmo que buscarCep, só que devolve null quando não achou (para quem não precisa saber o motivo).
export async function buscarPartesDoCep(cep: string): Promise<PartesDoCep | null> {
  const r = await buscarCep(cep);
  return typeof r === "string" ? null : r;
}

// Aviso para a pessoa quando o CEP não preencheu.
export function avisoDoCepQueFalhou(cep: string, motivo: "nao-existe" | "sem-resposta", temListaDeBairros: boolean): string {
  const depois = temListaDeBairros ? "escreva a rua e escolha o bairro abaixo." : "escreva a rua e o bairro abaixo.";
  return motivo === "nao-existe"
    ? `Não achei o CEP ${mascaraCEP(cep)}. Confira os números ou ${depois}`
    : `Não consegui buscar o CEP agora. Tente de novo ou ${depois}`;
}

export async function buscarEnderecoPorCep(cep: string): Promise<string | null> {
  const p = await buscarPartesDoCep(cep);
  if (!p) return null;
  return [p.rua, p.bairro, p.cidadeUf, p.cep ? `CEP ${p.cep}` : ""].filter(Boolean).join(", ");
}

export function telefoneComDDD(texto: string): boolean {
  let d = soDigitos(texto);
  if (d.length === 12 || d.length === 13) d = d.startsWith("55") ? d.slice(2) : "";
  return (d.length === 10 || d.length === 11) && d[0] !== "0";
}

// Valor em reais ou quantidade: só números e uma vírgula (o ponto vira vírgula).
export function filtrarValor(texto: string, casas = 2): string {
  const limpo = texto.replace(/\./g, ",").replace(/[^\d,]/g, "");
  const [inteiro, ...resto] = limpo.split(",");
  if (resto.length === 0) return inteiro.slice(0, 9);
  return `${inteiro.slice(0, 9)},${resto.join("").slice(0, casas)}`;
}

export function filtrarQuantidade(texto: string): string {
  return soDigitos(texto).slice(0, 7);
}

export function mascaraCPF(texto: string): string {
  const d = soDigitos(texto).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2");
}

export function mascaraCNPJ(texto: string): string {
  const d = soDigitos(texto).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function cpfValido(texto: string): boolean {
  const d = soDigitos(texto);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

export function cnpjValido(texto: string): boolean {
  const d = soDigitos(texto);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const digito = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

// CPF ou CNPJ no mesmo campo: até 11 números vira CPF (000.000.000-00), passou disso vira CNPJ.
export function mascaraDocumento(texto: string): string {
  const d = soDigitos(texto).slice(0, 14);
  return d.length <= 11 ? mascaraCPF(d) : mascaraCNPJ(d);
}

// Vazio vale (é opcional). Devolve a mensagem de erro, ou null se está certo. Igual ao servidor (Campos.DocumentoOpcional).
export function erroDocumento(texto: string): string | null {
  const d = soDigitos(texto);
  if (d.length === 0) return null;
  if (d.length === 11) return cpfValido(d) ? null : "Confira o CPF: algum número está errado.";
  if (d.length === 14) return cnpjValido(d) ? null : "Confira o CNPJ: algum número está errado.";
  return "O CPF tem 11 números e o CNPJ tem 14. Confira o que foi digitado.";
}
