// Linha pequena embaixo de um botão apagado, dizendo o que falta para ele funcionar.
export default function PorQueDesligado({ motivo, className = "" }: { motivo: string | null | undefined; className?: string }) {
  if (!motivo) return null;
  return (
    <p role="status" className={`text-xs font-medium text-amber-800 dark:text-amber-200 ${className}`}>
      {motivo}
    </p>
  );
}
