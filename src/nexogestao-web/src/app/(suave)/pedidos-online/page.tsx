"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, cardStyle } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { NOMES_DAS_CHAVES, linkDoCardapio, type TipoChavePix } from "../../../lib/pedidoOnline";
import { salvarImagem } from "../../../lib/exportarArte";

// Copia texto no celular também: no iPhone o jeito novo às vezes falha em silêncio, então cai no jeito antigo.
async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* tenta o jeito antigo */
  }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    campo.setSelectionRange(0, texto.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(campo);
    return ok;
  } catch {
    return false;
  }
}

interface Config {
  ativo: boolean;
  aceitaNoLocal: boolean;
  aceitaRetirar: boolean;
  aceitaEntrega: boolean;
  aviso: string | null;
  tipoChavePix: TipoChavePix | null;
  chavePix: string | null;
  nomeRecebedor: string | null;
  cidadeRecebedor: string | null;
  temPix: boolean;
}

const VAZIA: Config = { ativo: false, aceitaNoLocal: true, aceitaRetirar: true, aceitaEntrega: false, aviso: "", tipoChavePix: "Celular", chavePix: "", nomeRecebedor: "", cidadeRecebedor: "", temPix: false };

// Pedidos pelo site (lanchonete, restaurante, bar): a dona liga, escolhe como o cliente recebe e cadastra a chave Pix.
// O cliente abre o link (ou o QR Code da mesa), pede, e o pedido aparece em Comandas.
export default function PedidosOnlinePage() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [c, setC] = useState<Config>(VAZIA);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [mesa, setMesa] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [qrBlob, setQrBlob] = useState<Blob | null>(null);
  const [avisoLink, setAvisoLink] = useState<string | null>(null);
  const origem = typeof window !== "undefined" ? window.location.origin : "";

  const token = () => (typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null);

  useEffect(() => {
    (async () => {
      const t = token();
      if (!t) return router.push("/login");
      try {
        const res = await buscarMinhasEmpresas(t);
        if (res.status === 401) return router.push("/login");
        const empresas = await res.json();
        if (!empresas.length) return;
        const e = escolherEmpresa(empresas);
        setEmpresaId(e.id);
        setEmpresaNome(e.nome);
        setComandasHabilitadas(e.comandasHabilitadas ?? true);
        const r = await fetch(`${API_URL}/api/empresas/${e.id}/pedido-online`, { headers: { Authorization: `Bearer ${t}` } });
        if (r.status === 403) return setErro(`${MODULO_INDISPONIVEL_MSG} Só a dona da loja mexe aqui.`);
        if (r.ok) {
          const d = (await r.json()) as Config;
          setC({ ...d, aviso: d.aviso ?? "", chavePix: d.chavePix ?? "", nomeRecebedor: d.nomeRecebedor ?? "", cidadeRecebedor: d.cidadeRecebedor ?? "", tipoChavePix: d.tipoChavePix ?? "Celular" });
        }
      } finally {
        setCarregando(false);
      }
    })();
  }, [router]);

  const link = empresaId && origem ? linkDoCardapio(origem, empresaId) + (mesa.trim() ? `?mesa=${encodeURIComponent(mesa.trim())}` : "") : "";

  useEffect(() => {
    if (!link) return;
    import("qrcode")
      .then((m) => m.default.toDataURL(link, { margin: 1, width: 720 }))
      .then(async (url) => {
        setQr(url);
        // A imagem já fica pronta para o toque em "Salvar QR Code" (no iPhone, compartilhar precisa ser na hora do toque).
        setQrBlob(await (await fetch(url)).blob());
      })
      .catch(() => {
        setQr(null);
        setQrBlob(null);
      });
  }, [link]);

  async function salvar() {
    const t = token();
    if (!t || !empresaId || salvando) return;
    setSalvando(true);
    setErro(null);
    setOk(null);
    try {
      const r = await fetch(`${API_URL}/api/empresas/${empresaId}/pedido-online`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ ...c, chavePix: c.chavePix?.trim() || null }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível salvar.");
      setC({ ...d, aviso: d.aviso ?? "", chavePix: d.chavePix ?? "", nomeRecebedor: d.nomeRecebedor ?? "", cidadeRecebedor: d.cidadeRecebedor ?? "", tipoChavePix: d.tipoChavePix ?? "Celular" });
      setOk(d.ativo ? "Salvo. Os clientes já podem pedir pelo link." : "Salvo. O pedido pelo site está desligado.");
    } finally {
      setSalvando(false);
    }
  }

  const marcar = (campo: keyof Config) => (e: React.ChangeEvent<HTMLInputElement>) => setC((a) => ({ ...a, [campo]: e.target.checked }));
  const escrever = (campo: keyof Config) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setC((a) => ({ ...a, [campo]: e.target.value }));

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-2xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0 space-y-4">
        <PageHeader
          titulo="Pedidos pelo site"
          acao={
            <Link href="/comandas" className={botaoSecundario}>
              ← Comandas
            </Link>
          }
        />
        <p className="text-sm text-black/70 dark:text-white/70">
          O cliente abre o seu cardápio pelo celular, escolhe e manda o pedido. Ele aparece em Comandas, marcado “Pelo site”. Só aparecem os produtos ativos com estoque.
        </p>

        {carregando && <p className="text-sm">Carregando…</p>}
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        {ok && <p className="text-sm text-emerald-700 dark:text-emerald-400">{ok}</p>}

        {!carregando && empresaId && (
          <>
            <section className={`${cardStyle} p-4 space-y-3`}>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={c.ativo} onChange={marcar("ativo")} className="w-4 h-4" />
                Receber pedidos pelo site
              </label>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={c.aceitaNoLocal} onChange={marcar("aceitaNoLocal")} /> Comer no local (mesa)
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={c.aceitaRetirar} onChange={marcar("aceitaRetirar")} /> Retirar no balcão
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={c.aceitaEntrega} onChange={marcar("aceitaEntrega")} /> Entrega
                </label>
              </div>
              <div className="flex flex-col gap-1">
                <label className={labelStyle}>Aviso no topo do cardápio (opcional)</label>
                <input value={c.aviso ?? ""} onChange={escrever("aviso")} maxLength={200} placeholder="Ex.: Entrega só no Centro, taxa combinada no WhatsApp" className={inputStyle} />
              </div>
            </section>

            <section className={`${cardStyle} p-4 space-y-3`}>
              <h2 className="font-semibold">Pix da loja (opcional)</h2>
              <p className="text-sm text-black/70 dark:text-white/70">
                Com a chave aqui, o cliente vê um QR Code do Pix com o valor certo do pedido. O dinheiro cai direto na sua conta, sem taxa. O sistema não fica sabendo sozinho que caiu: confira no app do banco antes de fechar a comanda.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Tipo da chave</label>
                  <select value={c.tipoChavePix ?? "Celular"} onChange={escrever("tipoChavePix")} className={inputStyle}>
                    {(Object.keys(NOMES_DAS_CHAVES) as TipoChavePix[]).map((t) => (
                      <option key={t} value={t}>
                        {NOMES_DAS_CHAVES[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Chave Pix</label>
                  <input value={c.chavePix ?? ""} onChange={escrever("chavePix")} maxLength={80} className={inputStyle} />
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Nome de quem recebe</label>
                  <input value={c.nomeRecebedor ?? ""} onChange={escrever("nomeRecebedor")} maxLength={25} placeholder="Como aparece no banco" className={inputStyle} />
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Cidade</label>
                  <input value={c.cidadeRecebedor ?? ""} onChange={escrever("cidadeRecebedor")} maxLength={15} className={inputStyle} />
                </div>
              </div>
              <p className="text-xs text-black/60 dark:text-white/60">Para não usar Pix pelo site, deixe a chave vazia: o cliente paga na hora.</p>
            </section>

            <button onClick={salvar} disabled={salvando} className={botaoPrimario}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>

            {c.ativo && (
              <section className={`${cardStyle} p-4 space-y-3`}>
                <h2 className="font-semibold">Link e QR Code para os clientes</h2>
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Número da mesa (opcional, para o QR da mesa)</label>
                  <input value={mesa} onChange={(e) => setMesa(e.target.value.slice(0, 10))} className={`${inputStyle} w-32`} />
                </div>
                <p className="text-sm break-all">{link}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={botaoSecundario}
                    onClick={async () => setAvisoLink((await copiarTexto(link)) ? "Link copiado. Agora é só colar no WhatsApp." : "Não consegui copiar. Toque e segure no link acima para copiar.")}
                  >
                    Copiar link
                  </button>
                  <button
                    className={botaoSecundario}
                    onClick={async () => {
                      // No celular abre a lista de apps (WhatsApp...). Sem essa lista (computador), copia o link.
                      if (typeof navigator.share === "function") return navigator.share({ title: "Cardápio", url: link }).catch(() => {});
                      setAvisoLink((await copiarTexto(link)) ? "Link copiado. Agora é só colar no WhatsApp." : "Não consegui copiar. Toque e segure no link acima para copiar.");
                    }}
                  >
                    Enviar link
                  </button>
                  {qrBlob && (
                    <button
                      className={botaoSecundario}
                      onClick={async () => {
                        const nome = mesa.trim() ? `qr-mesa-${mesa.trim()}` : "qr-cardapio";
                        try {
                          const abriuLista = await salvarImagem(qrBlob, nome);
                          setAvisoLink(abriuLista ? "Escolha Salvar Imagem para guardar nas Fotos." : "QR Code baixado.");
                        } catch {
                          setAvisoLink("Não consegui salvar. Toque e segure no QR Code abaixo e escolha Salvar.");
                        }
                      }}
                    >
                      Salvar QR Code
                    </button>
                  )}
                </div>
                {avisoLink && <p className="text-sm text-emerald-700 dark:text-emerald-400">{avisoLink}</p>}
                {qr && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR Code do cardápio" className="w-48 h-48 bg-white rounded" />
                )}
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
