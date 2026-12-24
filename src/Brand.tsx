// Marca do Icarus: asa de três facetas, desenhada à mão em SVG (sem fundo).
// Coordenadas tiradas do logo aprovado (icarus-design/icarus-logo.png).

type MarkProps = { size?: number };

export function IcarusMark({ size = 24 }: MarkProps) {
  return (
    <svg
      className="icarus-mark"
      width={size}
      height={(size * 810) / 800}
      viewBox="240 215 800 810"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="icarus-facet-1" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#cfcfcf" />
          <stop offset="1" stopColor="#f8f7f7" />
        </linearGradient>
        <linearGradient id="icarus-facet-2" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#9a9ca2" />
          <stop offset="1" stopColor="#c9cacd" />
        </linearGradient>
        <linearGradient id="icarus-facet-3" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#6f727a" />
          <stop offset="1" stopColor="#9a9ca2" />
        </linearGradient>
      </defs>
      <polygon points="1035,220 480,645 245,1020 476,752 918,482" fill="url(#icarus-facet-1)" />
      <polygon points="947,525 836,692 466,845 245,1020 490,760" fill="url(#icarus-facet-2)" />
      <polygon points="838,745 735,848 438,915 245,1020 466,852" fill="url(#icarus-facet-3)" />
    </svg>
  );
}
