"use client";

import { useEffect, useState } from "react";
import { linkDoWhatsApp, textoDaTabela, textoDoLinkDeAgendamento, type ServicoDaTabela } from "../../lib/mensagensParaCliente";
import { useLinksDaLoja } from "./arte-chic/comum";
import { useEmpresa } from "./EmpresaContext";
import { SUAVE } from "./tokens";

type Item = "link" | "tabela";

// Início: o link de agendar e a tabela de serviços prontos para mandar, com Copiar e WhatsApp num toque.
export default function MandarParaCliente() {
  const { empresa, api } = useEmpresa();
  const links = useLinksDaLoja();
  const [servicos, setServicos] = useState<ServicoDaTabela[]>([]);
  const [copiado, setCopiado] = useState<Item | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    (async () => {
      const r = await api("/servicos");
      if (r.ok) setServicos(await r.json());
    })();
  }, [empresa?.id]);

  if (!empresa || !links.agendar) return null;

  const textos: Record<Item, string> = {
    link: textoDoLinkDeAgendamento(empresa.nome, links.agendar),
    tabela: textoDaTabela(empresa.nome, servicos, links.agendar),
  };

  async function copiar(item: Item) {
    setErro(null);
    try {
      await navigator.clipboard.writeText(textos[item]);
      setCopiado(item);
      setTimeout(() => setCopiado((c) => (c === item ? null : c)), 2500);
    } catch {
      setErro("Não consegui copiar neste aparelho. Use o botão do WhatsApp.");
    }
  }

  const linha = (item: Item, icone: string, titulo: string, detalhe: string, desligado = false) => (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold">
          <span aria-hidden="true">{icone}</span> {titulo}
        </p>
        <p className={`text-xs ${SUAVE.textoFraco}`}>{detalhe}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:w-64">
        <button type="button" disabled={desligado} onClick={() => copiar(item)} className={`${SUAVE.botaoSecundario} text-sm`}>
          {copiado === item ? "Copiado ✓" : "Copiar"}
        </button>
        <a
          href={desligado ? undefined : linkDoWhatsApp(textos[item])}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={desligado}
          className={`${SUAVE.botaoSucesso} text-sm ${desligado ? "pointer-events-none opacity-60" : ""}`}
        >
          WhatsApp
        </a>
      </div>
    </div>
  );

  return (
    <section data-ajuda="inicio-mandar" aria-label="Mandar para a cliente" className={`${SUAVE.cartao} space-y-4 p-4`}>
      <h2 className="font-semibold">Mandar para a cliente</h2>
      {linha("link", "📅", "Link para agendar", "A cliente escolhe o serviço, o dia e a hora sozinha.")}
      {linha("tabela", "📋", "Tabela de serviços", "Os serviços com os preços e o link para agendar.", servicos.length === 0)}
      {copiado && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
          Copiado. Agora é só colar na conversa da cliente.
        </p>
      )}
      {erro && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {erro}
        </p>
      )}
    </section>
  );
}
