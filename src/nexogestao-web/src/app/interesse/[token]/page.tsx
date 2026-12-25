"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { API_URL } from "../../../lib/api";
import { familiaCorpo, familiaTitulo, fonteCorpo, fonteTitulo } from "../../../lib/chic";
import { separarNomeEslogan } from "../../../lib/modulos";
import { mensagemDeInteresse, opcoesDeCompra, paletaDoStory, precoBr } from "../../../lib/storyProduto";
import { criarLinkWhatsAppComTexto } from "../../../lib/whatsapp";
import { useCoresDaFoto } from "../../_suave/useCoresDaFoto";
import SemQuebrar from "./_semQuebrar";
import { filtrarNomeDePessoa, mascaraTelefone } from "../../../lib/campos";

interface ProdutoInfo {
  disponivel: boolean;
  mensagem?: string | null;
  empresaNome: string;
  produtoNome: string;
  preco: number;
  fotoUrl?: string | null;
  faixasPreco?: { quantidade: number; preco: number }[] | null;
  itensDoCombo?: string | null;
  frase?: string | null; // frase curta da dona, embaixo do nome
  whatsApp?: string | null;
  // Pix da loja com o total de cada opção, já pronto para copiar (só vem quando a loja cadastrou a chave).
  pix?: { recebedor: string; opcoes: { quantidade: number; total: number; copiaECola: string }[] } | null;
}

async function mensagemDeErro(res: Response, padrao: string) {
  const data = await res.json().catch(() => null);
  return data?.mensagem ?? padrao;
}

// Página que abre quando a cliente toca no link do Story: mesmo visual da arte (cores da foto, letra de destaque),
// preço em reais, preço por quantidade, e o botão que abre o WhatsApp da loja com a mensagem pronta.
// Quem preferir pode deixar o nome e o celular para a loja chamar (cai na tela Interesses).
export default function InteressePage() {
  const params = useParams();
  const token = params.token as string;

  const [info, setInfo] = useState<ProdutoInfo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [consentimento, setConsentimento] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [quantidade, setQuantidade] = useState(1);
  const [qr, setQr] = useState<{ codigo: string; imagem: string } | null>(null); // QR do último código Pix gerado
  const [codigoCopiado, setCodigoCopiado] = useState<string | null>(null); // opção escolhida: 1 unidade ou uma oferta ("2 por R$ 25")

  useEffect(() => {
    if (!token) return;
    fetch(`${API_URL}/api/publico/interesses/${token}`)
      .then(async (res) => {
        if (!res.ok) {
          setErro("Link inválido.");
          return;
        }
        setInfo(await res.json());
      })
      .catch(() => setErro("Não consegui abrir agora. Tente de novo em instantes."))
      .finally(() => setCarregando(false));
  }, [token]);

  const cores = useCoresDaFoto(info?.fotoUrl ?? null);
  const p = useMemo(() => paletaDoStory(cores), [cores]);

  async function enviarInteresse(e: React.FormEvent) {
    e.preventDefault();
    if (enviando || !consentimento) return;
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch(`${API_URL}/api/publico/interesses/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nomeCliente: nome, celular, quantidade }),
      });

      if (res.status === 409) {
        setInfo((i) => (i ? { ...i, disponivel: false, mensagem: "Essa peça não está mais disponível." } : i));
        return;
      }

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível registrar seu interesse."));
        return;
      }

      setEnviado(true);
    } catch {
      setErro("Não consegui enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const fundo = `radial-gradient(90% 45% at 50% 22%, ${p.destaque}40 0%, transparent 70%), linear-gradient(170deg, ${p.fundo} 0%, ${p.fundoEscuro} 100%)`;
  const casca = (conteudo: React.ReactNode) => (
    <main
      className={`${fonteTitulo.variable} ${fonteCorpo.variable} min-h-dvh w-full`}
      style={{ background: fundo, color: p.texto, fontFamily: familiaCorpo, colorScheme: "dark" }}
    >
      <div className="mx-auto flex w-full max-w-md flex-col items-center px-5 pb-10 pt-8 text-center">{conteudo}</div>
    </main>
  );

  // QR Code do Pix da opção escolhida (muda quando a cliente troca a quantidade).
  const pixDaOpcao = info?.pix?.opcoes.find((o) => o.quantidade === quantidade) ?? info?.pix?.opcoes[0] ?? null;
  const codigoPix = pixDaOpcao?.copiaECola ?? null;
  useEffect(() => {
    if (!codigoPix) return;
    let vivo = true;
    import("qrcode")
      .then((m) => m.default.toDataURL(codigoPix, { margin: 1, width: 240 }))
      .then((imagem) => vivo && setQr({ codigo: codigoPix, imagem }))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [codigoPix]);
  const qrPix = qr && qr.codigo === codigoPix ? qr.imagem : null;
  const pixCopiado = !!codigoPix && codigoCopiado === codigoPix;

  if (carregando) return casca(<p style={{ color: p.textoSuave }}>Carregando…</p>);
  if (!info) return casca(<p style={{ color: p.textoSuave }}>{erro ?? "Link inválido."}</p>);

  const loja = separarNomeEslogan(info.empresaNome ?? "").nome;
  const opcoes = opcoesDeCompra(info.preco, info.faixasPreco);
  const escolhida = opcoes.find((o) => o.quantidade === quantidade) ?? opcoes[0];
  const temPix = !!(info.disponivel && pixDaOpcao);
  const linkZap = info.disponivel ? criarLinkWhatsAppComTexto(info.whatsApp, mensagemDeInteresse(info.produtoNome, escolhida, temPix)) : null;
  const linkComprovante = temPix && pixDaOpcao ? criarLinkWhatsAppComTexto(info.whatsApp, `Olá! Sou ${nome}. Confirmei interesse em ${info.produtoNome} (${precoBr(pixDaOpcao.total)}) e paguei o Pix. Segue o comprovante.`) : null;
  const botaoForte = { background: p.destaque, color: p.textoNoDestaque, boxShadow: `0 10px 28px ${p.destaque}55` };
  const campo = "w-full rounded-2xl border border-white/25 bg-white/10 px-4 py-3 text-base text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none";

  return casca(
    <>
      {loja && (
        <span className="text-xs font-semibold uppercase" style={{ letterSpacing: "0.2em", color: p.textoSuave }}>
          {loja}
        </span>
      )}
      <span
        className="mt-3 rounded-full px-4 py-1.5 text-[11px] font-semibold uppercase"
        style={{ letterSpacing: "0.2em", color: info.disponivel ? p.destaque : p.textoSuave, border: `1px solid ${info.disponivel ? p.destaque : p.textoSuave}` }}
      >
        {info.disponivel ? "Disponível agora" : "Esgotado"}
      </span>

      <div
        className="mt-5 aspect-square w-full max-w-[340px] overflow-hidden"
        style={{ borderRadius: 32, border: "3px solid rgba(255,255,255,0.85)", boxShadow: `0 18px 50px ${p.destaque}55, 0 6px 18px rgba(0,0,0,0.35)`, background: `linear-gradient(160deg, ${p.destaque}66, ${p.fundo})` }}
      >
        {info.fotoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={info.fotoUrl} alt={info.produtoNome} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-7xl">💎</span>
        )}
      </div>

      <h1 className="mt-6 break-words text-4xl font-semibold leading-tight" style={{ fontFamily: familiaTitulo }}>
        {info.produtoNome}
      </h1>
      {info.frase && (
        <p className="mt-2 max-w-[320px] text-base italic leading-snug" style={{ color: p.textoSuave }}>
          {info.frase}
        </p>
      )}
      {info.itensDoCombo && (
        <p className="mt-2 text-sm" style={{ color: p.textoSuave }}>
          🎁 {info.itensDoCombo}
        </p>
      )}

      {opcoes.length > 1 ? (
        <div className={`mt-5 w-full ${opcoes.length > 3 ? "grid max-w-[340px] grid-cols-2 gap-2 self-center" : "flex flex-col items-center gap-2"}`} role="radiogroup" aria-label="Escolha a opção">
          <span className={`text-sm font-semibold ${opcoes.length > 3 ? "col-span-2 text-center" : ""}`} style={{ color: p.textoSuave }}>
            Escolha a sua opção
          </span>
          {opcoes.map((f) => {
            const ativa = f.quantidade === escolhida.quantidade;
            return (
              <button
                key={f.quantidade}
                type="button"
                role="radio"
                aria-checked={ativa}
                onClick={() => setQuantidade(f.quantidade)}
                className={`flex w-full items-center justify-between gap-2 rounded-2xl text-left font-bold transition ${opcoes.length > 3 ? "px-3 py-3 text-base" : "max-w-[300px] px-5 py-3 text-lg"}`}
                style={ativa ? { ...botaoForte, border: `2px solid ${p.destaque}` } : { border: "2px solid rgba(255,255,255,0.35)", color: p.texto, background: "rgba(255,255,255,0.08)" }}
              >
                <span>
                  {f.quantidade} por {precoBr(f.preco)}
                </span>
                <span aria-hidden="true">{ativa ? "●" : "○"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <span className="mt-4 rounded-full px-6 py-3 text-3xl font-bold" style={botaoForte}>
          {precoBr(info.preco)}
        </span>
      )}

      {temPix && pixDaOpcao && (
        <SemQuebrar>
        <div className="mt-6 flex w-full max-w-[340px] flex-col items-center gap-3 rounded-3xl bg-white/10 p-5">
          <span className="text-sm font-semibold uppercase" style={{ letterSpacing: "0.12em", color: p.textoSuave }}>
            {enviado ? "Interesse confirmado! Pague com Pix" : "Pague com Pix"}
          </span>
          <span className="text-3xl font-bold">{precoBr(pixDaOpcao.total)}</span>
          {qrPix && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrPix} alt="QR Code do Pix" className="h-52 w-52 rounded-2xl bg-white p-2" />
          )}
          <button
            type="button"
            onClick={() => {
              try {
                navigator.clipboard?.writeText(pixDaOpcao.copiaECola)?.then(() => setCodigoCopiado(pixDaOpcao.copiaECola)).catch(() => {});
              } catch {
                /* sem acesso à área de transferência: a cliente ainda pode ler o QR */
              }
            }}
            className="min-h-12 w-full rounded-2xl px-5 text-base font-bold"
            style={botaoForte}
          >
            {pixCopiado ? "Copiado! Cole no app do banco" : "Copiar Pix copia e cola"}
          </button>
          <span className="text-xs" style={{ color: p.textoSuave }}>
            Confira se quem recebe é {info.pix?.recebedor}. Depois de pagar, mande o comprovante no WhatsApp.
          </span>
          {enviado && linkComprovante && (
            <a href={linkComprovante} target="_blank" rel="noopener noreferrer" className="flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-base font-bold" style={{ background: "#16a34a", color: "#fff" }}>
              Enviar comprovante no WhatsApp
            </a>
          )}
        </div>
        </SemQuebrar>
      )}

      <div className="mt-8 flex w-full flex-col gap-3">
        {!info.disponivel ? (
          <p className="rounded-2xl bg-white/10 p-4 text-sm">{info.mensagem ?? "Essa peça não está mais disponível."}</p>
        ) : enviado ? (
          <p role="status" className="rounded-2xl bg-white/10 p-4 text-sm">
            {temPix ? "Interesse registrado! Pague o Pix e envie o comprovante para reservar o seu. 💎" : "Interesse registrado! A loja vai te chamar no WhatsApp. 💎"}
          </p>
        ) : (
          <>
            {linkZap && !mostrarForm && (
              <a href={linkZap} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center justify-center rounded-2xl px-5 text-lg font-bold" style={botaoForte}>
                💬 Quero o meu pelo WhatsApp
              </a>
            )}
            {!mostrarForm ? (
              <button
                type="button"
                onClick={() => setMostrarForm(true)}
                className={linkZap ? "min-h-12 rounded-2xl px-5 text-sm font-semibold underline" : "flex min-h-14 items-center justify-center rounded-2xl px-5 text-lg font-bold"}
                style={linkZap ? { color: p.textoSuave } : botaoForte}
              >
                {linkZap ? "Prefiro que a loja me chame" : "Tenho interesse 💎"}
              </button>
            ) : (
              <form onSubmit={enviarInteresse} className="flex flex-col gap-3 rounded-3xl bg-white/10 p-5 text-left">
                {/* Voltar: a cliente desiste do formulário e volta a ver o botão do WhatsApp (e pode trocar a opção) */}
                <button
                  type="button"
                  onClick={() => {
                    setMostrarForm(false);
                    setErro(null);
                  }}
                  className="-ml-1 flex min-h-11 w-fit items-center gap-1.5 rounded-xl px-2 text-sm font-semibold"
                  style={{ color: p.textoSuave }}
                >
                  ← Voltar
                </button>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="int-nome" className="text-xs font-semibold" style={{ color: p.textoSuave }}>
                    Seu nome
                  </label>
                  <input id="int-nome" value={nome} onChange={(e) => setNome(filtrarNomeDePessoa(e.target.value))} maxLength={80} autoComplete="name" required autoFocus className={campo} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="int-cel" className="text-xs font-semibold" style={{ color: p.textoSuave }}>
                    WhatsApp (com DDD)
                  </label>
                  <input id="int-cel" type="tel" inputMode="tel" autoComplete="tel" value={celular} onChange={(e) => setCelular(mascaraTelefone(e.target.value))} placeholder="(11) 91234-5678" required className={campo} />
                </div>
                <label className="flex items-start gap-2 text-xs" style={{ color: p.textoSuave }}>
                  <input type="checkbox" checked={consentimento} onChange={(e) => setConsentimento(e.target.checked)} className="mt-0.5 h-4 w-4" required />
                  Concordo em ser contatado(a) pela loja no WhatsApp sobre esse item.
                </label>
                {erro && <p className="text-sm text-rose-200">{erro}</p>}
                <button type="submit" disabled={enviando || !consentimento} className="min-h-12 rounded-2xl px-5 text-base font-bold disabled:opacity-60" style={botaoForte}>
                  {enviando ? "Enviando…" : "Confirmar interesse"}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </>
  );
}
