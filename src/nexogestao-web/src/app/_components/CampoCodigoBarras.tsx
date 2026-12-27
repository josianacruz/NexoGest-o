"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { inputStyle } from "./ui";
import LeitorDeCodigo, { type AvisoDaLeitura } from "./LeitorDeCodigo";
import { normalizarCodigo } from "../../lib/codigoBarras";

// Campo único para o código de barras: aceita leitor USB/Bluetooth (que "digita" o código e aperta Enter),
// digitação à mão + Enter, e o botão 📷 que abre a câmera do celular.
// Com `sugestoes`, a cada letra ou número digitado aparece a lista do que combina, para tocar e escolher.
export type CampoCodigoBarrasRef = {
  focar: () => void;
  abrirCamera: () => void;
  fecharCamera: () => void;
  limparAviso: () => void;
  /** Põe texto no campo e o cursor nele (o balcão usa quando o leitor começa a "digitar" no campo da quantidade). */
  escrever: (texto: string) => void;
};
export type SugestaoDoCampo = { id: number; titulo: string; detalhe?: string };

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
    /** Lista do que combina com o texto digitado (filtra a lista já carregada, sem chamar a API a cada tecla). */
    sugestoes?: (texto: string) => SugestaoDoCampo[];
    /** Quando a pessoa toca numa sugestão. `digitado` é o texto que estava no campo (o balcão lê o "3*" dele). */
    aoEscolher?: (id: number, digitado?: string) => AvisoDaLeitura | void | Promise<AvisoDaLeitura | void>;
    /** Campo maior, para o balcão do computador. */
    grande?: boolean;
    /** Enter com o campo vazio. Devolve true quando cuidou dele (o balcão leva o cursor para o pagamento). */
    aoEnterVazio?: () => boolean;
    /** Algo na mesma linha, antes da busca (o balcão põe o campo da quantidade). */
    antes?: ReactNode;
  }
>(function CampoCodigoBarras(
  { aoLer, cameraContinua = false, autoFocus = false, placeholder = "Bipe o código ou escreva o nome", tituloDaCamera, sugestoes, aoEscolher, grande = false, aoEnterVazio, antes },
  ref,
) {
  const [texto, setTexto] = useState("");
  const [listaAberta, setListaAberta] = useState(false);
  const [destaque, setDestaque] = useState(-1);
  const [aviso, setAviso] = useState<AvisoDaLeitura>(null);
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    focar: () => input.current?.focus(),
    abrirCamera: () => setCamera(true),
    fecharCamera: () => setCamera(false),
    limparAviso: () => setAviso(null),
    escrever: (t: string) => {
      setTexto((atual) => atual + t);
      setListaAberta(true);
      input.current?.focus();
    },
  }));

  const lista = sugestoes && aoEscolher && texto.trim() ? sugestoes(texto) : [];
  const mostrarLista = listaAberta && !!sugestoes && !!aoEscolher && texto.trim().length > 0;

  async function escolher(item: SugestaoDoCampo) {
    const digitado = texto;
    setTexto("");
    setDestaque(-1);
    setListaAberta(false);
    setAviso((await aoEscolher?.(item.id, digitado)) || null);
    input.current?.focus();
  }

  async function enviar() {
    const digitado = texto.trim();
    if (!digitado) {
      if (aoEnterVazio?.()) {
        setAviso(null);
        return;
      }
      setAviso({ texto: "Bipe o código ou escreva o nome do produto.", tipo: "erro" });
      return;
    }
    setTexto("");
    setDestaque(-1);
    const resposta = (await aoLer(normalizarCodigo(digitado), digitado)) || null;
    setAviso(resposta);
    if (resposta?.manter) {
      setTexto(digitado);
      setListaAberta(true);
    }
    // pronto para o próximo bipe do leitor USB
    input.current?.focus();
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        {antes}
        <div className="relative min-w-0 flex-1">
        <input
          ref={input}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setListaAberta(true);
            setDestaque(-1);
            if (aviso) setAviso(null);
          }}
          onFocus={() => setListaAberta(true)}
          // Espera um pouco para o toque na sugestão chegar antes de fechar a lista.
          onBlur={() => setTimeout(() => setListaAberta(false), 200)}
          onKeyDown={(e) => {
            if (mostrarLista && lista.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              const passo = e.key === "ArrowDown" ? 1 : -1;
              setDestaque((d) => (d + passo + lista.length) % lista.length);
              return;
            }
            if (e.key === "Escape") {
              // Com texto no campo, o Esc só apaga o texto (no balcão, o Esc com o campo vazio tira o último item).
              if (texto) {
                e.preventDefault();
                setTexto("");
                setDestaque(-1);
              }
              setListaAberta(false);
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              // Enter com uma sugestão marcada pelas setas escolhe ela; senão vale o que foi digitado (leitor USB).
              const marcado = mostrarLista && destaque >= 0 ? lista[destaque] : undefined;
              void (marcado ? escolher(marcado) : enviar());
            }
          }}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          aria-label="Código de barras"
          aria-autocomplete={sugestoes ? "list" : undefined}
          aria-expanded={sugestoes ? mostrarLista && lista.length > 0 : undefined}
          placeholder={placeholder}
          className={`${inputStyle} w-full font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal ${grande ? "!h-16 !text-xl md:!text-2xl" : ""}`}
        />
        {mostrarLista && (
          <div
            role="listbox"
            aria-label="Produtos que combinam"
            className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-600 dark:bg-slate-900"
          >
            {lista.length === 0 ? (
              <p className="px-3 py-2.5 text-sm text-slate-500 dark:text-slate-400">Nenhum produto com “{texto.trim()}”.</p>
            ) : (
              lista.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={i === destaque}
                  // Não deixa o campo perder o foco antes do toque contar.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void escolher(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-violet-100 dark:text-slate-100 dark:hover:bg-violet-400/20 ${i === destaque ? "bg-violet-100 dark:bg-violet-400/20" : ""}`}
                >
                  <span className="min-w-0 truncate">{item.titulo}</span>
                  {item.detalhe && <span className="shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400">{item.detalhe}</span>}
                </button>
              ))
            )}
          </div>
        )}
        </div>
        <button
          type="button"
          onClick={() => setCamera(true)}
          aria-label="Ler código de barras com a câmera"
          className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-violet-600 px-4 text-base font-bold text-white shadow-sm hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400"
        >
          <span aria-hidden="true" className="text-xl leading-none">📷</span> Bipar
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
