// Tela "Pedidos pelo site": a parte da entrega (mínimo, bairros, horário, 18 anos), em texto para os campos.

// O que a dona preenche sobre a entrega, como texto (a tela converte ao salvar).
export interface FormDaEntrega {
  pedidoMinimo: string;
  bairros: { bairro: string; taxa: string }[];
  entregaOutros: boolean; // com lista: entrega também fora dela?
  taxaOutros: string; // com lista: taxa dos outros bairros; sem lista: taxa única
  usarHorario: boolean;
  dias: { aberto: boolean; abre: string; fecha: string }[]; // 0 = domingo
  confirmarIdade: boolean;
  tempoMin: string; // quanto tempo a entrega costuma levar, em minutos ("30" a "45"); vazio = não mostra previsão
  tempoMax: string;
}

export interface RegrasSalvas {
  pedidoMinimo?: number | null;
  bairros?: { bairro: string; taxa: number }[];
  taxaOutrosBairros?: number | null;
  horarios?: { dia: number; abre: string; fecha: string }[] | null;
  confirmarIdade?: boolean;
  tempoEntregaMin?: number | null;
  tempoEntregaMax?: number | null;
}

export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const texto = (n: number | null | undefined) => (n == null ? "" : n.toFixed(2).replace(".", ","));
const numero = (t: string) => {
  const limpo = t.replace(/[^\d,.]/g, "");
  if (!limpo) return null;
  const n = Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
  return Number.isFinite(n) ? n : NaN;
};

export function formDasRegras(r: RegrasSalvas | null | undefined, deposito = false): FormDaEntrega {
  const horarios = r?.horarios ?? null;
  const bairros = r?.bairros ?? [];
  return {
    pedidoMinimo: texto(r?.pedidoMinimo),
    bairros: bairros.map((b) => ({ bairro: b.bairro, taxa: texto(b.taxa) })),
    entregaOutros: bairros.length === 0 || r?.taxaOutrosBairros != null,
    taxaOutros: texto(r?.taxaOutrosBairros),
    usarHorario: !!horarios,
    dias: DIAS.map((_, dia) => {
      const h = horarios?.find((x) => x.dia === dia);
      return h ? { aberto: true, abre: h.abre, fecha: h.fecha } : { aberto: !horarios, abre: deposito ? "10:00" : "18:00", fecha: deposito ? "23:00" : "23:30" };
    }),
    confirmarIdade: r?.confirmarIdade ?? false,
    tempoMin: r?.tempoEntregaMin ? String(r.tempoEntregaMin) : "",
    tempoMax: r?.tempoEntregaMax ? String(r.tempoEntregaMax) : "",
  };
}

// Converte para o que a API recebe. Devolve o erro em vez do corpo quando algum valor não dá para ler.
export function regrasParaSalvar(f: FormDaEntrega): { erro: string } | { regras: object } {
  const minimo = numero(f.pedidoMinimo);
  if (Number.isNaN(minimo)) return { erro: "Confira o pedido mínimo." };
  const bairros = [];
  for (const b of f.bairros) {
    if (!b.bairro.trim()) continue;
    const t = numero(b.taxa);
    if (Number.isNaN(t)) return { erro: `Confira a taxa de ${b.bairro.trim()}.` };
    bairros.push({ bairro: b.bairro.trim(), taxa: t ?? 0 });
  }
  const outros = numero(f.taxaOutros);
  if (Number.isNaN(outros)) return { erro: "Confira a taxa de entrega." };
  const taxaOutrosBairros = bairros.length === 0 ? outros : f.entregaOutros ? (outros ?? 0) : null;
  const horarios = f.usarHorario ? f.dias.flatMap((d, dia) => (d.aberto ? [{ dia, abre: d.abre, fecha: d.fecha }] : [])) : null;
  const minutos = (t: string) => {
    const limpo = t.replace(/\D/g, "");
    return limpo ? Number(limpo) : null;
  };
  const tempoEntregaMin = minutos(f.tempoMin ?? "");
  const tempoEntregaMax = minutos(f.tempoMax ?? "");
  if ((tempoEntregaMin ?? 0) > 600 || (tempoEntregaMax ?? 0) > 600) return { erro: "O tempo da entrega vai até 600 minutos." };
  return { regras: { pedidoMinimo: minimo, bairros, taxaOutrosBairros, horarios, confirmarIdade: f.confirmarIdade, tempoEntregaMin, tempoEntregaMax } };
}

