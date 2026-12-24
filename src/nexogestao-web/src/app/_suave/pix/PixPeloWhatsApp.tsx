"use client";

import { useState } from "react";
import { textoDoErro } from "../../../lib/api";
import { linkDaPaginaDePagar, mensagemDoPixPeloWhatsApp, primeiroNome, type AssuntoDoPix } from "../../../lib/linkDePagamento";
import { separarNomeEslogan } from "../../../lib/modulos";
import { criarLinkWhatsAppComTexto, normalizarTelefone } from "../../../lib/whatsapp";
import { mascaraTelefone } from "../../../lib/campos";
import { useEmpresa } from "../EmpresaContext";
import { SUAVE } from "../tokens";
import { usePixDaLoja } from "./usePixDaLoja";

export interface ParaQuemVaiOPix {
  id?: number | null; // cliente do cadastro (para salvar o WhatsApp quando falta)
  nome: string | null;
  telefone?: string | null;
}

// Antes de mandar (ex.: na venda, registrar a venda primeiro). Devolve o valor e a referência que valem,
// ou null para não mandar (a própria tela já mostra o erro).
export type AntesDeMandar = () => Promise<{ valor: number; referencia: string } | null>;

// Fica ao lado do "Mostrar QR Code do Pix": manda no WhatsApp do cliente o link da página de pagar,
// com o QR Code e o Pix copia e cola já no valor certo. O QR na tela continua igual, para quem paga ali mesmo.
// Cliente sem WhatsApp no cadastro: aparece o aviso com o campo para colocar o número (opcional), que já fica salvo.
export default function PixPeloWhatsApp({
  valor,
  referencia,
  para,
  assunto = "compra",
  antesDeMandar,
  aoSalvarTelefone,
  rotulo,
  avisoSemCliente,
  desligado = false,
}: {
  valor: number;
  referencia: string;
  para: ParaQuemVaiOPix | null;
  assunto?: AssuntoDoPix;
  antesDeMandar?: AntesDeMandar;
  aoSalvarTelefone?: (clienteId: number, telefone: string) => void;
  rotulo?: string;
  avisoSemCliente?: string; // texto quando ainda não tem cliente escolhido (sem ele, não mostra nada)
  desligado?: boolean;
}) {
  const { empresa, api } = useEmpresa();
  const pix = usePixDaLoja();
  const [numero, setNumero] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Link pronto (para abrir de novo, se o celular não abriu o WhatsApp sozinho).
  const [pronto, setPronto] = useState<{ chave: string; whatsapp: string; nome: string | null } | null>(null);
  // A venda já foi registrada mas o link não saiu (sem rede): tenta de novo sem registrar outra venda.
  const [pendente, setPendente] = useState<{ valor: number; referencia: string; telefone: string; nome: string | null } | null>(null);

  if (!pix?.temPix || !empresa) return null; // sem chave Pix, o PixNaHora já mostra onde cadastrar
  if (!(valor > 0) && !pendente && !pronto) return null;

  const nome = primeiroNome(para?.nome) ?? para?.nome ?? null;
  const telefoneDoCadastro = normalizarTelefone(para?.telefone);
  const chaveAtual = `${valor}|${referencia}|${para?.id ?? ""}|${telefoneDoCadastro ?? ""}`;
  const linkPronto = pronto && pronto.chave === chaveAtual ? pronto.whatsapp : null;
  const loja = separarNomeEslogan(empresa.nome).nome;

  async function criarLink(v: number, ref: string) {
    const res = await api("/pix/link", { method: "POST", body: JSON.stringify({ valor: v, referencia: ref }) });
    const d = await res.json().catch(() => null);
    if (!res.ok || !d?.codigo) throw new Error(d?.mensagem ?? "Não consegui criar o link do Pix. Tente de novo.");
    return linkDaPaginaDePagar(window.location.origin, d.codigo as string);
  }

  async function mandar(telefone: string, quem: string | null) {
    setErro(null);
    setAviso(null);
    setEnviando(true);
    // Abre a aba já no toque: o celular bloqueia janela aberta depois de esperar o servidor.
    const janela = window.open("", "_blank");
    if (janela) janela.opener = null;
    try {
      let alvo = pendente ?? { valor, referencia, telefone, nome: quem };
      if (!pendente && antesDeMandar) {
        let r: Awaited<ReturnType<AntesDeMandar>> = null;
        try {
          r = await antesDeMandar();
        } catch (e) {
          setErro(textoDoErro(e, "Não deu para registrar agora. Tente de novo."));
        }
        if (!r) {
          janela?.close();
          return;
        }
        alvo = { ...alvo, valor: r.valor, referencia: r.referencia };
        setPendente(alvo); // até o link sair, um novo toque não registra outra venda
      }
      let link: string;
      try {
        link = await criarLink(alvo.valor, alvo.referencia);
      } catch (e) {
        janela?.close();
        setErro(
          antesDeMandar
            ? `A venda foi registrada, mas o link do Pix não saiu: ${textoDoErro(e, (e as Error).message)} Toque de novo para mandar.`
            : textoDoErro(e, (e as Error).message)
        );
        return;
      }
      const whatsapp = criarLinkWhatsAppComTexto(alvo.telefone, mensagemDoPixPeloWhatsApp({ nome: alvo.nome, loja, valor: alvo.valor, link, assunto }));
      if (!whatsapp) {
        janela?.close();
        setErro("Esse número não parece um WhatsApp. Confira o DDD.");
        return;
      }
      setPendente(null);
      setPronto({ chave: chaveAtual, whatsapp, nome: primeiroNome(alvo.nome) });
      if (janela) janela.location.href = whatsapp;
      else setAviso("Toque em Abrir o WhatsApp para mandar a mensagem.");
    } finally {
      setEnviando(false);
    }
  }

  async function salvarEMandar() {
    const digitado = normalizarTelefone(numero);
    if (!digitado) {
      setErro("Digite o WhatsApp com DDD, por exemplo (16) 99999-9999.");
      return;
    }
    if (para?.id) {
      try {
        const res = await api(`/clientes/${para.id}/telefone`, { method: "PUT", body: JSON.stringify({ telefone: numero.trim() }) });
        if (res.ok) aoSalvarTelefone?.(para.id, numero.trim());
        else if (res.status === 400) {
          const d = await res.json().catch(() => null);
          setErro(d?.mensagem ?? "Confira o número.");
          return;
        }
        // Sem permissão para mexer no cadastro: manda assim mesmo, só não fica salvo.
        else setAviso("Não deu para salvar o número no cadastro, mas o link vai assim mesmo.");
      } catch {
        /* sem rede: o mandar abaixo mostra o erro */
      }
    }
    await mandar(digitado, para?.nome ?? null);
  }

  const bloqueado = desligado || enviando;

  if (pendente)
    return (
      <div className="grid w-full gap-1">
        <button type="button" disabled={enviando} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSucesso} justify-self-start`} onClick={() => mandar(pendente.telefone, pendente.nome)}>
          {enviando ? "Preparando…" : "Mandar o link do Pix de novo"}
        </button>
        {erro && <p className="text-xs text-rose-700 dark:text-rose-300">{erro}</p>}
      </div>
    );

  // Venda registrada e a tela já limpou: fica o aviso, com o link para abrir o WhatsApp de novo.
  if (pronto && !linkPronto && !(valor > 0))
    return (
      <p className={`w-full rounded-xl ${SUAVE.seloOk} p-2.5 text-xs`}>
        Pix mandado{pronto.nome ? ` para ${pronto.nome}` : ""}. Se o WhatsApp não abriu,{" "}
        <a href={pronto.whatsapp} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
          toque aqui
        </a>
        .
      </p>
    );

  if (!para)
    return avisoSemCliente ? <p className={`w-full text-xs ${SUAVE.textoFraco}`}>{avisoSemCliente}</p> : null;

  return (
    <div className="grid w-full gap-1.5">
      {telefoneDoCadastro ? (
        <span className="inline-flex flex-col items-start gap-0.5">
          <button type="button" disabled={bloqueado} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSucesso}`} onClick={() => mandar(telefoneDoCadastro, para.nome)}>
            {enviando ? "Preparando…" : rotulo ?? `Mandar Pix no WhatsApp${nome ? ` de ${nome}` : ""}`}
          </button>
          <span className={`text-xs ${SUAVE.textoFraco}`}>Vai o link com o QR Code e o Pix copia e cola no valor certo.</span>
        </span>
      ) : (
        <div className="grid gap-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
          <p>
            {para.id
              ? `${nome ?? "Este cliente"} não tem WhatsApp no cadastro. Se quiser mandar o link do Pix, coloque o número (não é obrigatório, e já fica salvo):`
              : `Quer mandar o link do Pix no WhatsApp${nome ? ` de ${nome}` : " do cliente"}? Coloque o número (não é obrigatório):`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={numero}
              onChange={(e) => setNumero(mascaraTelefone(e.target.value))}
              placeholder="(16) 99999-9999"
              aria-label={`WhatsApp${nome ? ` de ${nome}` : ""}`}
              className={`${SUAVE.campo} !w-44 !py-2`}
            />
            <button type="button" disabled={bloqueado || !numero.trim()} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSucesso}`} onClick={salvarEMandar}>
              {enviando ? "Preparando…" : antesDeMandar ? (para.id ? "Salvar, finalizar e mandar o Pix" : "Finalizar e mandar o Pix") : para.id ? "Salvar e mandar no WhatsApp" : "Mandar no WhatsApp"}
            </button>
          </div>
        </div>
      )}
      {linkPronto && (
        <a href={linkPronto} target="_blank" rel="noopener noreferrer" className={`text-xs font-semibold underline ${SUAVE.textoSuave}`}>
          Abrir o WhatsApp
        </a>
      )}
      {aviso && <p className={`text-xs ${SUAVE.textoSuave}`}>{aviso}</p>}
      {erro && <p className="text-xs text-rose-700 dark:text-rose-300">{erro}</p>}
    </div>
  );
}
