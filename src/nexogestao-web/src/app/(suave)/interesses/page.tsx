"use client";

import { reais } from "../../../lib/dinheiro";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Nav from "../../_components/Nav";
import Modal from "../../_components/Modal";
import PageHeader from "../../_components/PageHeader";
import { botaoSecundario, botaoPrimario, cardStyle, labelStyle } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG, moduloIndisponivel } from "../../../lib/api";
import { abrirWhatsApp, mensagemInteresseProduto } from "../../../lib/whatsapp";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";

interface VendaResumo {
  id: number;
  total: number;
  formaPagamento: string;
  parcelas?: number | null;
  troco?: number | null;
  saldoDevedor?: number | null;
  clienteNome?: string | null;
  data: string;
  itens: { produtoId: number; quantidade: number; precoUnitario: number }[];
}

type StatusInteresse = "Novo" | "Reservado" | "Convertido" | "Perdido";

interface Interesse {
  id: number;
  clienteId: number;
  clienteNome: string;
  clienteTelefone?: string | null;
  produtoId: number;
  produtoNome: string;
  produtoPreco: number;
  quantidade?: number; // opção que a cliente escolheu no link ("2 por R$ 25")
  produtoFotoUrl?: string | null;
  status: StatusInteresse;
  vendaId?: number | null;
  dataCriacao: string;
}

const STATUS_ESTILO: Record<StatusInteresse, string> = {
  Novo: "bg-violet-100 text-violet-900 dark:bg-violet-300/20 dark:text-violet-50",
  Reservado: "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100",
  Convertido: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100",
  Perdido: "bg-slate-100 text-slate-600 line-through dark:bg-slate-700 dark:text-slate-300",
};

// Rótulos em linguagem simples pra quem não usa termos de sistema no dia a dia.
const STATUS_LABEL: Record<StatusInteresse, string> = {
  Novo: "Novo",
  Reservado: "Reservado",
  Convertido: "Vendido",
  Perdido: "Não avançou",
};

const FILTROS: { chave: string; label: string }[] = [
  { chave: "", label: "Todos" },
  { chave: "Novo", label: "Novos" },
  { chave: "Reservado", label: "Reservados" },
  { chave: "Convertido", label: "Vendidos" },
  { chave: "Perdido", label: "Não avançaram" },
];

async function mensagemDeErro(res: Response, padrao: string) {
  const data = await res.json().catch(() => null);
  return data?.mensagem ?? padrao;
}

export default function InteressesPage() {
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [interesses, setInteresses] = useState<Interesse[]>([]);
  const [filtro, setFiltro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [vendaPopup, setVendaPopup] = useState<VendaResumo | null>(null);
  const [carregandoVenda, setCarregandoVenda] = useState(false);

  const router = useRouter();

  function getToken() {
    return typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null;
  }

  async function carregar(status = filtro) {
    const token = getToken();
    if (!token) {
      router.push("/login");
      return;
    }
    try {
      const resEmpresas = await buscarMinhasEmpresas(token);
      if (resEmpresas.status === 401) {
        router.push("/login");
        return;
      }
      const empresas = await resEmpresas.json();
      if (empresas.length === 0) {
        setErro("Você ainda não tem nenhuma empresa cadastrada.");
        return;
      }
      setEmpresaId(escolherEmpresa(empresas).id);
      setEmpresaNome(escolherEmpresa(empresas).nome);
      setComandasHabilitadas(escolherEmpresa(empresas).comandasHabilitadas ?? true);

      const url = `${API_URL}/api/empresas/${escolherEmpresa(empresas).id}/interesses${status ? `?status=${status}` : ""}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (moduloIndisponivel(res)) {
        setErro(MODULO_INDISPONIVEL_MSG);
        return;
      }
      setInteresses(await res.json());
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar(filtro);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro]);

  function chamarNoWhatsApp(i: Interesse) {
    const abriu = abrirWhatsApp(i.clienteTelefone, mensagemInteresseProduto(i.clienteNome, (i.quantidade ?? 1) > 1 ? `${i.quantidade} ${i.produtoNome}` : i.produtoNome, i.produtoPreco));
    if (!abriu) setErro("Esse cliente não tem telefone cadastrado.");
  }

  async function reservar(i: Interesse) {
    if (!empresaId || salvando) return;
    const token = getToken();
    if (!token) return;
    setSalvando(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/interesses/${i.id}/reservar`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível reservar."));
        return;
      }
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  async function marcarPerdido(i: Interesse) {
    if (!empresaId || salvando) return;
    const token = getToken();
    if (!token) return;
    setSalvando(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/interesses/${i.id}/perdido`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível marcar como perdido."));
        return;
      }
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  // Manda pra Vendas já com cliente e produto escolhidos — quem completa a
  // venda ali é o mesmo endpoint que já cuida de cobrança automaticamente.
  function irVenderNaTelaDeVendas(i: Interesse) {
    const params = new URLSearchParams({
      interesseId: String(i.id),
      clienteId: String(i.clienteId),
      clienteNome: i.clienteNome,
      produtoId: String(i.produtoId),
      produtoNome: i.produtoNome,
      produtoPreco: String(i.produtoPreco),
    });
    router.push(`/vendas?${params.toString()}`);
  }

  async function verVenda(vendaId: number) {
    if (!empresaId) return;
    const token = getToken();
    if (!token) return;
    setCarregandoVenda(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/vendas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const vendas: VendaResumo[] = await res.json();
      const venda = vendas.find((v) => v.id === vendaId);
      if (venda) setVendaPopup(venda);
    } finally {
      setCarregandoVenda(false);
    }
  }

  function formatarData(iso: string) {
    const d = new Date(iso);
    return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  }

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-3xl mx-auto px-4 sm:px-5 py-6 w-full min-w-0">
        <PageHeader titulo="Quem quer comprar" />
        <p className="-mt-4 mb-5 text-sm text-black/60 dark:text-white/60">Pessoas que viram um produto no seu link ou Story e pediram para comprar. Chame no WhatsApp e, quando fechar, toque em Vender agora.</p>

        {!carregando && interesses.filter((i) => i.status === "Novo").length > 0 && filtro === "" && (
          <div className="rounded-xl bg-violet-200 text-violet-950 hover:bg-violet-300 dark:bg-violet-300/25 dark:text-violet-50 px-4 py-3 mb-4 flex items-center gap-2 text-sm font-medium">
            <span className="text-lg">👉</span>
            {interesses.filter((i) => i.status === "Novo").length === 1
              ? "1 pessoa nova interessada — chame no WhatsApp!"
              : `${interesses.filter((i) => i.status === "Novo").length} pessoas novas interessadas — chame no WhatsApp!`}
          </div>
        )}

        <div className="flex flex-wrap gap-2 mb-4">
          {FILTROS.map((f) => (
            <button
              key={f.chave}
              onClick={() => setFiltro(f.chave)}
              className={filtro === f.chave ? botaoPrimario : botaoSecundario}
            >
              {f.label}
            </button>
          ))}
        </div>

        {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}

        <div className="flex flex-col gap-3">
          {interesses.map((i) => (
            <div
              key={i.id}
              className={`${cardStyle} p-4 flex flex-col gap-3 ${
                i.status === "Novo" ? "border-indigo-400 dark:border-indigo-500 ring-1 ring-indigo-400/30" : ""
              }`}
            >
              <div className="flex items-center gap-3">
                {i.produtoFotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={i.produtoFotoUrl} alt="" className="w-14 h-14 object-cover rounded-lg shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-black/5 dark:bg-white/5 flex items-center justify-center text-xl shrink-0">
                    💎
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="leading-snug flex items-center gap-2 flex-wrap">
                    <span>
                      <span className="font-semibold">{i.clienteNome}</span>
                      <span className="text-black/60 dark:text-white/60"> quer </span>
                      <span className="font-semibold">{(i.quantidade ?? 1) > 1 ? `${i.quantidade} × ${i.produtoNome}` : i.produtoNome}</span>
                    </span>
                    <span className={`shrink-0 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${STATUS_ESTILO[i.status]}`}>
                      {STATUS_LABEL[i.status]}
                    </span>
                  </div>
                  <div className="text-sm text-black/60 dark:text-white/60">
                    {i.produtoPreco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {formatarData(i.dataCriacao)}
                  </div>
                </div>
              </div>

              {i.status === "Novo" && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-black/5 dark:border-white/5">
                  <button
                    onClick={() => chamarNoWhatsApp(i)}
                    className="h-11 w-full inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold bg-emerald-100 text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-400/20 dark:text-emerald-100"
                  >
                    💬 Chamar no WhatsApp
                  </button>
                  <div className="flex items-center justify-center gap-3 text-xs">
                    <button data-ajuda="interesse-reservar" onClick={() => reservar(i)} disabled={salvando} className="text-black/60 dark:text-white/60 hover:underline">
                      Reservar
                    </button>
                    <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
                    <button onClick={() => irVenderNaTelaDeVendas(i)} className="text-black/60 dark:text-white/60 hover:underline">
                      Já vendeu
                    </button>
                    <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
                    <button onClick={() => marcarPerdido(i)} disabled={salvando} className="text-black/60 dark:text-white/55 hover:text-red-600 hover:underline">
                      Não avançou
                    </button>
                  </div>
                </div>
              )}

              {i.status === "Reservado" && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-black/5 dark:border-white/5">
                  <button
                    onClick={() => irVenderNaTelaDeVendas(i)}
                    className="h-11 w-full inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold bg-violet-200 text-violet-950 hover:bg-violet-300 dark:bg-violet-300/25 dark:text-violet-50"
                  >
                    ✅ Vender agora
                  </button>
                  <div className="flex items-center justify-center gap-3 text-xs">
                    <button onClick={() => chamarNoWhatsApp(i)} className="text-black/60 dark:text-white/60 hover:underline">
                      WhatsApp
                    </button>
                    <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
                    <button onClick={() => marcarPerdido(i)} disabled={salvando} className="text-black/60 dark:text-white/55 hover:text-red-600 hover:underline">
                      Não avançou
                    </button>
                  </div>
                </div>
              )}

              {i.status === "Convertido" && i.vendaId && (
                <button
                  onClick={() => verVenda(i.vendaId!)}
                  disabled={carregandoVenda}
                  className="pt-2 border-t border-black/5 dark:border-white/5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline text-left"
                >
                  Ver venda #{i.vendaId}
                </button>
              )}
            </div>
          ))}

          {!carregando && interesses.length === 0 && (
            <div className="text-center py-10">
              <p className="text-2xl mb-1">💎</p>
              <p className="text-sm text-black/60 dark:text-white/60">
                Nenhum interesse ainda. Crie uma Story em Produtos e compartilhe o link!
              </p>
            </div>
          )}
        </div>
      </main>

      {vendaPopup && (
        <Modal titulo={`Venda #${vendaPopup.id}`} onFechar={() => setVendaPopup(null)}>
          <div className="flex flex-col gap-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className={labelStyle}>Data/hora</div>
                <div>{new Date(vendaPopup.data).toLocaleString("pt-BR")}</div>
              </div>
              <div>
                <div className={labelStyle}>Cliente</div>
                <div>{vendaPopup.clienteNome ?? "Consumidor não identificado"}</div>
              </div>
              <div>
                <div className={labelStyle}>Pagamento</div>
                <div>
                  {vendaPopup.formaPagamento}
                  {vendaPopup.parcelas && vendaPopup.parcelas > 1 ? ` ${vendaPopup.parcelas}x` : ""}
                </div>
              </div>
              <div>
                <div className={labelStyle}>Total</div>
                <div className="font-semibold">{reais(vendaPopup.total)}</div>
              </div>
            </div>

            {vendaPopup.troco != null && vendaPopup.troco > 0 && (
              <p className="text-green-600 font-medium">Troco: {reais(vendaPopup.troco)}</p>
            )}
            {vendaPopup.saldoDevedor != null && vendaPopup.saldoDevedor > 0 && (
              <p className="text-amber-600 font-medium">Saldo devedor: {reais(vendaPopup.saldoDevedor)}</p>
            )}

            <div className="flex justify-end mt-1">
              <button onClick={() => setVendaPopup(null)} className={botaoPrimario}>
                Fechar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
