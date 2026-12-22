"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reduzirImagem } from "../../../../lib/imagem";
import { normalizarTelefone } from "../../../../lib/whatsapp";
import { E } from "../../_estilo";
import { enviarAvaliacao } from "../../_avaliacao";
import { DICAS_DE_FOTO, FOTOS_PEDIDAS } from "../../../../lib/dicasDeFoto";
import { filtrarNomeDePessoa, mascaraTelefone } from "../../../../lib/campos";

const MAX_FOTOS = FOTOS_PEDIDAS.length;

interface Foto {
  base64: string;
  previa: string; // miniatura para mostrar na tela
}

// Serviço que precisa de avaliação: em vez dos horários, a cliente manda de 1 a 3 fotos (o celular reduz cada uma
// antes de enviar). Depois ela recebe um link para acompanhar a resposta e marcar o horário.
export default function EnvioDeFotos({
  empresaId,
  servico,
  nomeInicial,
  celularInicial,
  aoGuardarCliente,
}: {
  empresaId: number;
  servico: { id: number; nome: string };
  nomeInicial: string;
  celularInicial: string;
  aoGuardarCliente: (nome: string, celular: string) => void;
}) {
  const router = useRouter();
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [nome, setNome] = useState(nomeInicial);
  const [celular, setCelular] = useState(celularInicial);
  const [comentario, setComentario] = useState("");
  const [preparando, setPreparando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files ?? []).slice(0, MAX_FOTOS - fotos.length);
    e.target.value = ""; // permite escolher a mesma foto de novo depois de tirar
    if (arquivos.length === 0) return;
    setErro(null);
    setPreparando(true);
    try {
      const novas: Foto[] = [];
      for (const a of arquivos) {
        const r = await reduzirImagem(a);
        novas.push({ base64: r.dadosBase64, previa: r.miniatura });
      }
      setFotos((atuais) => [...atuais, ...novas].slice(0, MAX_FOTOS));
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui abrir essa foto. Tente outra.");
    } finally {
      setPreparando(false);
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando || preparando) return;
    if (fotos.length === 0) return setErro("Escolha pelo menos 1 foto.");
    if (nome.trim().length < 2) return setErro("Escreva seu nome.");
    if (!normalizarTelefone(celular)) return setErro("Confira o WhatsApp: use o DDD e o número, por exemplo (11) 91234-5678.");
    setErro(null);
    setEnviando(true);
    const r = await enviarAvaliacao(empresaId, { servicoId: servico.id, nomeCliente: nome.trim(), celular: celular.trim(), comentario: comentario.trim(), fotos: fotos.map((f) => f.base64) });
    if (!r.ok) {
      setEnviando(false);
      return setErro(r.mensagem);
    }
    aoGuardarCliente(nome.trim(), celular.trim());
    router.push(`/avaliacao/${r.dados.token}?novo=1`);
  }

  return (
    <form onSubmit={enviar} aria-label="Enviar fotos para avaliação" className="grid gap-4">
      <div className={`${E.cartao} p-4`}>
        <p className={`${E.titulo} text-lg font-semibold`}>Antes de marcar, mande fotos do seu cabelo</p>
        <p className={`mt-1 text-sm ${E.suave}`}>
          Para {servico.nome}, o valor depende de como o cabelo está hoje. Mande de 1 a 3 fotos (de frente, de costas e das pontas) e a gente te responde com o valor. Depois você escolhe o horário pelo mesmo link.
        </p>
      </div>

      <div className={`${E.cartao} p-4`}>
        <p className="text-sm font-semibold">Como tirar as fotos</p>
        <ul className={`mt-2 grid gap-1.5 text-sm ${E.suave}`}>
          {DICAS_DE_FOTO.map((d) => (
            <li key={d} className="flex gap-2">
              <span aria-hidden="true">✓</span>
              <span>{d}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className={E.rotulo}>
          Fotos ({fotos.length} de {MAX_FOTOS})
        </p>
        <ul className="grid grid-cols-3 gap-3">
          {fotos.map((f, i) => (
            <li key={i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.previa} alt={FOTOS_PEDIDAS[i] ?? `Foto ${i + 1}`} className="aspect-square w-full rounded-2xl object-cover" />
              <button type="button" onClick={() => setFotos((a) => a.filter((_, j) => j !== i))} aria-label={`Tirar a foto ${i + 1}`} className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-sm font-bold text-[#2F3036] shadow">
                ✕
              </button>
            </li>
          ))}
          {fotos.length < MAX_FOTOS && (
            <li>
              <label className={`${E.chip} aspect-square w-full cursor-pointer gap-1 text-center`}>
                <span className="text-2xl" aria-hidden="true">
                  {preparando ? "⏳" : "📷"}
                </span>
                <span className="text-xs font-semibold">{preparando ? "Preparando…" : FOTOS_PEDIDAS[fotos.length]}</span>
                <input type="file" accept="image/*" multiple className="sr-only" onChange={escolher} disabled={preparando} />
              </label>
            </li>
          )}
        </ul>
      </div>

      <div>
        <label htmlFor="av-comentario" className={E.rotulo}>
          Quer contar algo? (opcional)
        </label>
        <textarea id="av-comentario" className={`${E.campo} h-24 py-3`} maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Ex.: fiz progressiva há 3 meses" />
      </div>
      <div>
        <label htmlFor="av-nome" className={E.rotulo}>
          Seu nome
        </label>
        <input id="av-nome" className={E.campo} value={nome} onChange={(e) => setNome(filtrarNomeDePessoa(e.target.value))} autoComplete="name" autoCapitalize="words" maxLength={80} required />
      </div>
      <div>
        <label htmlFor="av-celular" className={E.rotulo}>
          Seu WhatsApp (com DDD)
        </label>
        <input id="av-celular" className={E.campo} type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" value={celular} onChange={(e) => setCelular(mascaraTelefone(e.target.value))} maxLength={20} required />
        <p className={`mt-1.5 text-xs ${E.suave}`}>
          Só o salão vê as suas fotos, e elas são apagadas 30 dias depois da resposta. Ao enviar, você concorda com a{" "}
          <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
            política de privacidade
          </a>
          .
        </p>
      </div>

      {erro && (
        <p role="alert" className={E.erro}>
          {erro}
        </p>
      )}
      <button type="submit" disabled={enviando || preparando} className={E.botao}>
        {enviando ? "Enviando…" : "Enviar fotos para avaliação"}
      </button>
    </form>
  );
}
