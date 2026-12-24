// Marca do Icarus: placa grafite arredondada com três lâminas metálicas.
// Desenho de design-v2/marca/marca-icarus.svg (viewBox 1256). Na barra de título usa 24 px; na tela inicial, 160 px.

type MarkProps = { size?: number };

export function IcarusMark({ size = 24 }: MarkProps) {
  return (
    <svg
      className="icarus-mark"
      width={size}
      height={size}
      viewBox="0 0 1256 1256"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="icarus-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b2e36" />
          <stop offset="1" stopColor="#15161b" />
        </linearGradient>
        <linearGradient id="icarus-logo-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbfaf6" />
          <stop offset="1" stopColor="#e6e3dc" />
        </linearGradient>
        <linearGradient id="icarus-logo-mid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#dadbdd" />
          <stop offset="1" stopColor="#b8babe" />
        </linearGradient>
        <linearGradient id="icarus-logo-bot" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b9bcc2" />
          <stop offset="1" stopColor="#9a9ea6" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="1256" height="1256" rx="262" fill="url(#icarus-logo-bg)" />
      <polygon points="245.00,1020.00 480.00,645.00 1035.00,222.00 918.00,482.00 475.00,752.00" fill="url(#icarus-logo-top)" />
      <polygon points="245.00,1020.00 475.00,752.00 946.00,525.00 838.00,692.00 465.00,845.00" fill="url(#icarus-logo-mid)" />
      <polygon points="245.00,1020.00 465.00,845.00 838.00,745.00 735.00,848.00 438.00,915.00" fill="url(#icarus-logo-bot)" />
    </svg>
  );
}
