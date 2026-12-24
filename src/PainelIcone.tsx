/** Ícone de recolher/abrir uma barra lateral: quadro com uma divisória à esquerda (mesmo traço do conjunto).
 *  Usado nas duas barras (arquivos à esquerda, Git e Claude à direita) para ficarem iguais. */
export function PainelIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x={3} y={4} width={18} height={16} rx={3} />
      <path d="M9 4v16" />
    </svg>
  );
}
