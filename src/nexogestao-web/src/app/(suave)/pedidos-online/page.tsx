"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { artePng } from "../../../lib/exportarArte";
import { separarNomeEslogan } from "../../../lib/modulos";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, cardStyle } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { linkDoCardapio } from "../../../lib/pedidoOnline";
import { COR_PADRAO_CARDAPIO, corSugeridaPelasFotos, corValida, textoSobre } from "../../../lib/corCardapio";
import { salvarImagem } from "../../../lib/exportarArte";
import { copiarTexto } from "../../../lib/copiar";
import PixDaLojaForm from "../../_suave/pix/PixDaLojaForm";

interface Config {
  ativo: boolean;
  aceitaNoLocal: boolean;
  aceitaRetirar: boolean;
  aceitaEntrega: boolean;
  aviso: string | null;
  corCardapio: string | null;
  temPix: boolean;
}

const VAZIA: Config = { ativo: false, aceitaNoLocal: true, aceitaRetirar: true, aceitaEntrega: false, aviso: "", corCardapio: null, temPix: false };
const CORES_PRONTAS = ["#b45309", "#dc2626", "#ea580c", "#16a34a", "#0f766e", "#2563eb", "#7c3aed", "#db2777", "#2f3036"];

// Pedidos pelo site (lanchonete, restaurante, bar): a dona liga e escolhe como o cliente recebe.
// O Pix usa a chave Pix da loja (a mesma das outras telas de pagamento), que dá para mudar aqui ou em Configurações.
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
  const [cartaoBlob, setCartaoBlob] = useState<Blob | null>(null);
  const cartaoRef = useRef<HTMLDivElement>(null);
  const [avisoLink, setAvisoLink] = useState<string | null>(null);
  const [buscandoCor, setBuscandoCor] = useState(false);
  const corAtual = corValida(c.corCardapio) ?? COR_PADRAO_CARDAPIO;

  // Sugestão automática: cor predominante da foto do produto, para combinar com o cardápio.
  async function usarCorDaFoto() {
    const t = token();
    if (!t || !empresaId || buscandoCor) return;
    setBuscandoCor(true);
    setErro(null);
    try {
      const r = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos`, { headers: { Authorization: `Bearer ${t}` } });
      const produtos = r.ok ? await r.json() : [];
      const cor = await corSugeridaPelasFotos((Array.isArray(produtos) ? produtos : []).map((p: { fotoUrl?: string | null }) => p.fotoUrl));
      if (cor) setC((a) => ({ ...a, corCardapio: cor }));
      else setErro("Não achei uma cor viva nas fotos dos produtos. Escolha a cor na mão aqui embaixo.");
    } finally {
      setBuscandoCor(false);
    }
  }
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
          setC({ ...d, aviso: d.aviso ?? "", corCardapio: corValida(d.corCardapio) });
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

  // O cartão de mesa (nome da loja + QR + "Mesa 3") vira imagem assim que o QR fica pronto. Fica pronto antes do toque,
  // porque no iPhone a lista de compartilhar só abre se for na hora do toque.
  useEffect(() => {
    if (!qr || !cartaoRef.current) return;
    let vivo = true;
    const no = cartaoRef.current;
    const relogio = setTimeout(() => {
      artePng(no, 1080)
        .then((b) => vivo && setCartaoBlob(b))
        .catch(() => vivo && setCartaoBlob(null));
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(relogio);
    };
  }, [qr, mesa, empresaNome]);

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
        body: JSON.stringify(c),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível salvar.");
      setC({ ...d, aviso: d.aviso ?? "", corCardapio: corValida(d.corCardapio) });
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
        <section className={`${cardStyle} p-4 space-y-2`}>
          <h2 className="font-semibold">Como funciona</h2>
          <p className="text-sm text-black/70 dark:text-white/70">
            O seu cliente faz o pedido pelo próprio celular, sem baixar nada. Você não precisa anotar: o pedido chega pronto no sistema.
          </p>
          <ol className="text-sm space-y-1 list-decimal pl-5">
            <li>Marque <strong>Receber pedidos pelo site</strong> e toque em <strong>Salvar</strong>.</li>
            <li>Mande o link pelo WhatsApp ou imprima o QR Code e coloque no balcão ou nas mesas.</li>
            <li>O cliente aponta a câmera do celular para o QR Code. Abre o seu cardápio, ele escolhe e manda o pedido.</li>
            <li>O pedido aparece em <strong>Comandas</strong> com o selo “Pelo site”. Você prepara, recebe e fecha a comanda como sempre.</li>
          </ol>
          <p className="text-xs text-black/60 dark:text-white/60">
            Se a loja tiver a chave Pix cadastrada, o cliente vê o QR Code de pagamento com o valor certo depois de mandar o pedido. No cardápio só aparecem os produtos ativos que têm estoque.
          </p>
        </section>

        {carregando && <p className="text-sm">Carregando…</p>}
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        {ok && <p className="text-sm text-emerald-700 dark:text-emerald-400">{ok}</p>}

        {!carregando && empresaId && (
          <>
            <section className={`${cardStyle} p-4 space-y-3`}>
              <h2 className="font-semibold">Ligar os pedidos</h2>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={c.ativo} onChange={marcar("ativo")} className="w-4 h-4" />
                Receber pedidos pelo site
              </label>
              <p className="text-xs text-black/60 dark:text-white/60">Desmarcado, o cardápio mostra “Pedidos fechados” e ninguém consegue pedir. Marcado e salvo, o link e o QR Code do cardápio aparecem no fim desta tela. Escolha abaixo como o cliente pode receber:</p>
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
              <div className="flex flex-col gap-2">
                <label className={labelStyle}>Cor do cardápio</label>
                <p className="text-xs text-black/60 dark:text-white/60">
                  É a cor do nome da loja, dos preços e dos botões que o cliente vê. Escolha a cor que você quer,
                  ou toque em “Usar a cor da foto do produto” que o sistema pega a cor predominante da foto.
                  Sem escolher, o cardápio já usa a cor da foto sozinho.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {CORES_PRONTAS.map((cor) => (
                    <button key={cor} type="button" aria-label={`Usar a cor ${cor}`} aria-pressed={corAtual === cor}
                      onClick={() => setC((a) => ({ ...a, corCardapio: cor }))}
                      className={`h-11 w-11 rounded-full border-2 ${corAtual === cor ? "border-black dark:border-white" : "border-black/10"}`}
                      style={{ backgroundColor: cor }} />
                  ))}
                  <label className="flex items-center gap-2 text-sm">
                    <input type="color" value={corAtual} onChange={(e) => setC((a) => ({ ...a, corCardapio: e.target.value }))}
                      className="h-11 w-14 cursor-pointer rounded-xl border border-black/10 bg-transparent" />
                    Outra cor
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={usarCorDaFoto} disabled={buscandoCor} className={botaoSecundario}>
                    {buscandoCor ? "Olhando as fotos…" : "Usar a cor da foto do produto"}
                  </button>
                  {c.corCardapio && (
                    <button type="button" onClick={() => setC((a) => ({ ...a, corCardapio: null }))} className={botaoSecundario}>
                      Voltar para a cor da foto sozinho
                    </button>
                  )}
                </div>
                <div className="rounded-2xl border border-black/10 p-3" aria-hidden="true">
                  <p className="text-lg font-bold" style={{ color: corAtual }}>{empresaNome || "Nome da loja"}</p>
                  <p className="font-semibold" style={{ color: corAtual }}>R$ 25,00</p>
                  <span className="mt-2 inline-flex min-h-11 items-center rounded-full px-5 font-semibold"
                    style={{ backgroundColor: corAtual, color: textoSobre(corAtual) }}>Continuar</span>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className={labelStyle}>Aviso no topo do cardápio (opcional)</label>
                <input value={c.aviso ?? ""} onChange={escrever("aviso")} maxLength={200} placeholder="Ex.: Entrega só no Centro, taxa combinada no WhatsApp" className={inputStyle} />
              </div>
            </section>

            <button onClick={salvar} disabled={salvando} className={botaoPrimario}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>

            <p className="text-sm text-black/70 dark:text-white/70">
              Com o Pix da loja cadastrado abaixo, o cliente que pede pelo site vê o QR Code com o valor certo do pedido. Sem chave, ele paga na hora.
            </p>
            <PixDaLojaForm />

            {c.ativo && (
              <section className={`${cardStyle} p-4 space-y-3`}>
                <h2 className="font-semibold">QR Code do cardápio para os clientes</h2>
                <p className="text-sm text-black/70 dark:text-white/70">
                  Este QR Code e este link abrem o <strong>seu cardápio</strong> no celular do cliente, para ele fazer o pedido. Não é QR de pagamento: o Pix aparece para o cliente só depois que ele manda o pedido.
                </p>
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Número da mesa (opcional)</label>
                  <input value={mesa} onChange={(e) => setMesa(e.target.value.slice(0, 10))} inputMode="numeric" placeholder="Ex.: 3" className={`${inputStyle} w-32`} />
                  <span className="text-xs text-black/60 dark:text-white/60">
                    Para o balcão ou o WhatsApp, deixe vazio. Para mesas, coloque o número e salve um cartão para cada mesa: o pedido já chega dizendo de qual mesa é.
                  </span>
                </div>
                <p className="text-sm break-all text-black/70 dark:text-white/70">{link}</p>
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
                  {(cartaoBlob || qrBlob) && (
                    <button
                      className={botaoSecundario}
                      onClick={async () => {
                        const nome = mesa.trim() ? `cartao-mesa-${mesa.trim()}` : "cartao-cardapio";
                        try {
                          const abriuLista = await salvarImagem((cartaoBlob ?? qrBlob)!, nome);
                          setAvisoLink(abriuLista ? "Escolha Salvar Imagem para guardar nas Fotos." : "QR Code baixado.");
                        } catch {
                          setAvisoLink("Não consegui salvar. Toque e segure no QR Code abaixo e escolha Salvar.");
                        }
                      }}
                    >
                      Salvar cartão com QR Code
                    </button>
                  )}
                </div>
                {avisoLink && <p className="text-sm text-emerald-700 dark:text-emerald-400">{avisoLink}</p>}
                {qr && (
                  <>
                    <p className="text-xs text-black/60 dark:text-white/60">Assim fica o cartão para imprimir ou mostrar no celular:</p>
                    <div
                      ref={cartaoRef}
                      style={{ width: 320, background: "#FFFFFF", color: "#2F3036", borderRadius: 24, padding: 24, textAlign: "center", border: "1px solid #EADFD6" }}
                    >
                      <p style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{separarNomeEslogan(empresaNome || "Cardápio").nome}</p>
                      <p style={{ fontSize: 15, margin: "6px 0 14px" }}>Faça seu pedido pelo celular</p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qr} alt="QR Code do cardápio" style={{ width: 220, height: 220, margin: "0 auto", display: "block" }} />
                      {mesa.trim() && <p style={{ fontSize: 26, fontWeight: 700, margin: "12px 0 0" }}>Mesa {mesa.trim()}</p>}
                      <p style={{ fontSize: 13, margin: "12px 0 0", lineHeight: 1.5 }}>
                        1. Aponte a câmera do celular para o código
                        <br />
                        2. Escolha o que quer
                        <br />
                        3. Toque em Mandar pedido
                      </p>
                    </div>
                  </>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
