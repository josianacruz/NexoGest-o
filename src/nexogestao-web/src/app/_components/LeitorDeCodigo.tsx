"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { leituraRepetida, normalizarCodigo, digitoVerificadorOk } from "../../lib/codigoBarras";

// Leitor de código de barras pela câmera traseira do celular.
// Android (Chrome): usa o leitor que já vem no navegador (BarcodeDetector), que é o mais rápido.
// iPhone e o resto: usa a biblioteca ZXing, carregada só quando a câmera abre (não pesa nas outras telas).
// `continuo`: fica aberto lendo um produto atrás do outro (venda). Sem ele, fecha na primeira leitura (cadastro).

// `manter`: o texto digitado volta para o campo, com a lista aberta (achou vários: a pessoa escolhe pelas setas).
export type AvisoDaLeitura = { texto: string; tipo: "ok" | "erro"; manter?: boolean } | null;

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "codabar"];

interface DetectorNativo {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

function bipe() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.frequency.value = 1500;
    vol.gain.value = 0.08;
    osc.connect(vol).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    osc.onended = () => ctx.close();
  } catch {
    /* sem som não atrapalha a venda */
  }
  navigator.vibrate?.(60);
}

function mensagemDoErroDaCamera(e: unknown): string {
  const nome = (e as { name?: string })?.name;
  if (!window.isSecureContext) return "A câmera só abre no endereço com https.";
  if (nome === "NotAllowedError" || nome === "SecurityError")
    return "O navegador não deixou usar a câmera. Libere a câmera para este site nas configurações do navegador e toque em Tentar de novo.";
  if (nome === "NotFoundError" || nome === "OverconstrainedError") return "Não achei uma câmera neste aparelho.";
  if (nome === "NotReadableError") return "A câmera está sendo usada por outro app. Feche o outro app e tente de novo.";
  return "Não consegui abrir a câmera. Você ainda pode digitar o código.";
}

export default function LeitorDeCodigo({
  titulo = "Aponte para o código de barras",
  continuo = false,
  aoLer,
  onFechar,
}: {
  titulo?: string;
  continuo?: boolean;
  /** Recebe o código já limpo. Pode devolver um aviso para aparecer embaixo (ex.: "Coca-Cola 2 L adicionada"). */
  aoLer: (codigo: string) => AvisoDaLeitura | void | Promise<AvisoDaLeitura | void>;
  onFechar: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [aviso, setAviso] = useState<AvisoDaLeitura>(null);
  const [lidos, setLidos] = useState(0);
  // A câmera fica ligada entre um desenho e outro da tela: guarda sempre a versão mais nova das funções.
  const aoLerRef = useRef(aoLer);
  const fecharRef = useRef(onFechar);
  useLayoutEffect(() => {
    aoLerRef.current = aoLer;
    fecharRef.current = onFechar;
  });

  useEffect(() => {
    let parado = false;
    let stream: MediaStream | null = null;
    let pararZxing: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ultima: { codigo: string; quando: number } | null = null;
    let ocupado = false;

    async function tratar(bruto: string) {
      const codigo = normalizarCodigo(bruto);
      const agora = Date.now();
      if (!codigo || ocupado || leituraRepetida(ultima, codigo, agora)) {
        if (codigo && ultima?.codigo === codigo) ultima = { codigo, quando: agora }; // ainda na frente da câmera
        return;
      }
      // Código de mercado com último dígito errado = leitura torta. Ignora e espera a próxima, que costuma vir certa.
      if (!digitoVerificadorOk(codigo)) return;
      ultima = { codigo, quando: agora };
      ocupado = true;
      bipe();
      try {
        const resposta = await aoLerRef.current(codigo);
        if (resposta) setAviso(resposta);
        setLidos((n) => n + 1);
      } finally {
        ocupado = false;
      }
      if (!continuo && !parado) fecharRef.current();
    }

    async function iniciar() {
      setErro(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setErro(mensagemDoErroDaCamera({ name: "NotFoundError" }));
        return;
      }
      const Nativo = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorNativo }).BarcodeDetector;
      let formatosNativos: string[] = [];
      try {
        const suportados: string[] =
          (await (Nativo as unknown as { getSupportedFormats?: () => Promise<string[]> })?.getSupportedFormats?.()) ?? [];
        formatosNativos = FORMATOS.filter((f) => suportados.includes(f));
      } catch {
        formatosNativos = [];
      }

      const restricoes: MediaStreamConstraints = {
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      };

      try {
        if (Nativo && formatosNativos.length > 0) {
          stream = await navigator.mediaDevices.getUserMedia(restricoes);
          if (parado) return;
          const v = video.current!;
          v.srcObject = stream;
          await v.play().catch(() => {});
          const detector = new Nativo({ formats: formatosNativos });
          const olhar = async () => {
            if (parado) return;
            try {
              if (v.readyState >= 2) {
                const achados = await detector.detect(v);
                if (achados[0]?.rawValue) await tratar(achados[0].rawValue);
              }
            } catch {
              /* quadro ruim: tenta o próximo */
            }
            if (!parado) timer = setTimeout(olhar, 120);
          };
          olhar();
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          if (parado) return;
          const leitor = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120 });
          const controles = await leitor.decodeFromConstraints(restricoes, video.current!, (resultado) => {
            if (resultado) void tratar(resultado.getText());
          });
          if (parado) controles.stop();
          else pararZxing = () => controles.stop();
        }
      } catch (e) {
        if (!parado) setErro(mensagemDoErroDaCamera(e));
      }
    }

    iniciar();
    return () => {
      parado = true;
      if (timer) clearTimeout(timer);
      pararZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [continuo, tentativa]);

  // Esc fecha, como nas outras janelas
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fecharRef.current();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <p className="text-base font-semibold leading-snug">{titulo}</p>
        <button
          type="button"
          onClick={onFechar}
          className="h-11 shrink-0 rounded-2xl bg-white/15 px-4 text-sm font-semibold hover:bg-white/25"
        >
          {continuo && lidos > 0 ? "Concluir" : "Fechar"}
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video ref={video} className="absolute inset-0 h-full w-full object-cover" playsInline muted autoPlay />
        {!erro && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative h-36 w-[80%] max-w-sm rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/90" />
            </div>
          </div>
        )}
        {erro && (
          <div className="absolute inset-0 grid place-items-center p-6">
            <div className="max-w-sm rounded-2xl bg-white p-5 text-center text-slate-800">
              <p className="text-sm">{erro}</p>
              <div className="mt-4 flex justify-center gap-2">
                <button type="button" onClick={() => setTentativa((t) => t + 1)} className="h-11 rounded-2xl bg-violet-200 px-4 text-sm font-semibold text-violet-950">
                  Tentar de novo
                </button>
                <button type="button" onClick={onFechar} className="h-11 rounded-2xl bg-slate-100 px-4 text-sm font-semibold">
                  Digitar o código
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="min-h-24 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {aviso ? (
          <p
            role="status"
            className={`rounded-2xl px-4 py-3 text-sm font-semibold ${aviso.tipo === "ok" ? "bg-emerald-500/90" : "bg-amber-400 text-amber-950"}`}
          >
            {aviso.texto}
          </p>
        ) : (
          <p className="text-sm text-white/75">
            {continuo
              ? "Passe um produto de cada vez. Ler o mesmo de novo soma mais um."
              : "Segure o celular a um palmo do código, com boa luz."}
          </p>
        )}
      </div>
    </div>
  );
}
