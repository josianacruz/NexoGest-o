"use client";

import { useEffect, useState } from "react";
import { criarLinkWhatsAppComTexto } from "../../lib/whatsapp";
import { SUAVE } from "./tokens";

export interface PessoaParaChamar {
  id: number;
  nome: string;
  telefone: string | null;
  detalhe: string; // ex.: "Última vez há 64 dias" ou "Dia 12"
}

const chave = (grupo: string, empresaId: number, id: number) => `nexo_${grupo}_${empresaId}_${id}`;

// Lista pronta: cada linha tem um botão que abre o WhatsApp com a mensagem escrita. Nada é enviado sozinho.
// Marca "Chamada hoje" no aparelho para a dona saber onde parou.
export default function ListaDeChamada({ grupo, empresaId, pessoas, mensagem, vazio }: { grupo: string; empresaId: number; pessoas: PessoaParaChamar[]; mensagem: (p: PessoaParaChamar) => string; vazio: string }) {
  const [feitas, setFeitas] = useState<Set<number>>(new Set());
  const hoje = new Date().toDateString();

  useEffect(() => {
    try {
      setFeitas(new Set(pessoas.filter((p) => localStorage.getItem(chave(grupo, empresaId, p.id)) === hoje).map((p) => p.id)));
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }, [pessoas, grupo, empresaId, hoje]);

  if (pessoas.length === 0) return <p className={`${SUAVE.cartao} p-5 text-center text-sm ${SUAVE.textoSuave}`}>{vazio}</p>;

  return (
    <ul className="grid gap-2">
      {pessoas.map((p) => {
        const link = criarLinkWhatsAppComTexto(p.telefone, mensagem(p));
        const feita = feitas.has(p.id);
        return (
          <li key={p.id} className={`${SUAVE.cartao} flex items-center gap-3 p-3`}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.nome}</p>
              <p className={`text-sm ${SUAVE.textoSuave}`}>{p.detalhe}</p>
            </div>
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  try {
                    localStorage.setItem(chave(grupo, empresaId, p.id), hoje);
                  } catch {
                    /* ignora */
                  }
                  setFeitas((s) => new Set(s).add(p.id));
                }}
                className={`${SUAVE.botaoPequeno} shrink-0 ${feita ? SUAVE.seloNeutro : SUAVE.seloOk}`}
              >
                {feita ? "✓ Enviada hoje" : "💬 Enviar"}
              </a>
            ) : (
              <span className={`${SUAVE.selo} shrink-0 ${SUAVE.seloAviso}`}>Sem WhatsApp</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
