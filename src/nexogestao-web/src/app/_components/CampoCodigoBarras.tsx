"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { inputStyle } from "./ui";
import LeitorDeCodigo, { type AvisoDaLeitura } from "./LeitorDeCodigo";
import { normalizarCodigo } from "../../lib/codigoBarras";

// Campo único para o código de barras: aceita leitor USB/Bluetooth (que "digita" o código e aperta Enter),
// digitação à mão + Enter, e o botão 📷 que abre a câmera do celular.
export type CampoCodigoBarrasRef = { focar: () => void; abrirCamera: () => void; fecharCamera: () => void };

const CampoCodigoBarras = forwardRef<
  CampoCodigoBarrasRef,
  {
    /** `digitado` vem só quando a pessoa escreveu no campo (pode ser o nome do produto); a câmera manda só o código. */
    aoLer: (codigo: string, digitado?: string) => AvisoDaLeitura | void | Promise<AvisoDaLeitura | void>;
    /** Câmera fica aberta lendo vários (venda). Sem isso fecha na primeira leitura (cadastro). */
    cameraContinua?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    tituloDaCamera?: string;
  }
>(function CampoCodigoBarras({ aoLer, cameraContinua = false, autoFocus = false, placeholder = "Bipe o código ou escreva o nome", tituloDaCamera }, ref) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<AvisoDaLeitura>(null);
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    focar: () => input.current?.focus(),
    abrirCamera: () => setCamera(true),
    fecharCamera: () => setCamera(false),
  }));

  async function enviar() {
    const digitado = texto.trim();
    if (!digitado) {
      setAviso({ texto: "Bipe o código ou escreva o nome do produto.", tipo: "erro" });
      return;
    }
    setTexto("");
    setAviso((await aoLer(normalizarCodigo(digitado), digitado)) || null);
    // pronto para o próximo bipe do leitor USB
    input.current?.focus();
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <input
          ref={input}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (aviso) setAviso(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void enviar();
            }
          }}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          aria-label="Código de barras"
          placeholder={placeholder}
          className={`${inputStyle} min-w-0 flex-1 font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
        />
        <button
          type="button"
          onClick={() => setCamera(true)}
          aria-label="Ler com a câmera"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-200 text-xl text-violet-950 hover:bg-violet-300 sm:h-11 sm:w-11 dark:bg-violet-300/25 dark:text-violet-50"
        >
          📷
        </button>
      </div>
      {aviso && (
        <p role="status" className={`text-xs font-medium ${aviso.tipo === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-300"}`}>
          {aviso.texto}
        </p>
      )}
      {camera && (
        <LeitorDeCodigo
          titulo={tituloDaCamera}
          continuo={cameraContinua}
          aoLer={(codigo) => aoLer(codigo)}
          onFechar={() => setCamera(false)}
        />
      )}
    </div>
  );
});

export default CampoCodigoBarras;
