// Ícones desenhados à mão em SVG (sem biblioteca). Traço fino, cantos arredondados.
import { PALETTE } from "./palette";

type IconProps = { size?: number; color?: string };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export function Chevron({ open, size = 12 }: { open: boolean; size?: number }) {
  return (
    <svg {...base(size)} className={`chev ${open ? "open" : ""}`}>
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

export function FolderIcon({ open, size = 15 }: { open: boolean; size?: number }) {
  return (
    <svg {...base(size)} className="ico-folder" style={{ color: open ? PALETTE.text : PALETTE.text2 }}>
      {open ? (
        <path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3l1.2 1.4h5.8c.7 0 1.2.5 1.2 1.2v.4H4.2L2 12.2V4.2zM3.7 6.9h11.2l-1.8 5.6c-.1.4-.5.7-.9.7H2.5l1.2-6.3z" fill="currentColor" stroke="none" fillOpacity="0.9" />
      ) : (
        <path d="M2 4.3c0-.7.5-1.2 1.2-1.2h3l1.3 1.5h5.3c.7 0 1.2.5 1.2 1.2v5.8c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2V4.3z" fill="currentColor" stroke="none" fillOpacity="0.9" />
      )}
    </svg>
  );
}

// Cor por tipo de arquivo, pensada para fundo escuro.
const TYPE: Record<string, { color: string; label?: string }> = {
  ts: { color: PALETTE.function },
  tsx: { color: PALETTE.function },
  js: { color: PALETTE.number },
  jsx: { color: PALETTE.number },
  rs: { color: PALETTE.type },
  json: { color: PALETTE.warning },
  md: { color: PALETTE.string },
  css: { color: PALETTE.keyword },
  html: { color: PALETTE.error },
  py: { color: PALETTE.type },
  toml: { color: PALETTE.warning },
  lock: { color: PALETTE.textMuted },
  svg: { color: PALETTE.text2 },
  png: { color: PALETTE.text2 },
  jpg: { color: PALETTE.text2 },
  ico: { color: PALETTE.text2 },
  icns: { color: PALETTE.text2 },
};

export function fileColor(name: string): string {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return TYPE[ext]?.color ?? PALETTE.textMuted;
}

export function FileIcon({ name, size = 14 }: { name: string; size?: number }) {
  const color = fileColor(name);
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const lower = name.toLowerCase();
  const isImage = ["svg", "png", "jpg", "ico", "icns"].includes(ext);
  const isConfig = lower.startsWith(".") || ["toml", "json", "lock"].includes(ext);
  return (
    <svg {...base(size)} className="ico-file" style={{ color }}>
      <path d="M4 1.8h5.2L12.4 5v8.2c0 .4-.3.8-.8.8H4c-.4 0-.8-.4-.8-.8V2.6c0-.4.4-.8.8-.8z" />
      <path d="M9.2 1.8V5h3.2" />
      {isImage ? (
        <>
          <circle cx="6" cy="8" r="1" fill="currentColor" stroke="none" />
          <path d="M4.4 12l2.2-2.2 1.6 1.4 1-.8 1.6 1.6" />
        </>
      ) : isConfig ? (
        <path d="M6 8.6h4M6 11h2.6" />
      ) : (
        <path d="M5.2 8.4h5.6M5.2 10.8h4" />
      )}
    </svg>
  );
}

export function Icon({ name, size = 14, color }: { name: string } & IconProps) {
  // Ícones pequenos para os botões do editor e do terminal.
  const common = { ...base(size), style: color ? { color } : undefined };
  switch (name) {
    case "terminal":
      return (
        <svg {...common}>
          <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2" />
          <path d="M4.5 6.2l2 1.8-2 1.8M8.4 10.2h3" />
        </svg>
      );
    case "graph":
      return (
        <svg {...common}>
          <circle cx="4" cy="3.5" r="1.5" />
          <circle cx="4" cy="12.5" r="1.5" />
          <circle cx="12" cy="8" r="1.5" />
          <path d="M4 5v6M4 8c0 0 4 0 6.5 0" />
        </svg>
      );
    case "editor":
      return (
        <svg {...common}>
          <path d="M3 2.5h7l3 3v8H3z" />
          <path d="M5.5 8.5l1.5 1.5 3-3" />
        </svg>
      );
    case "gear":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="2.2" />
          <path d="M8 1.6v2M8 12.4v2M1.6 8h2M12.4 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M8 3v10M3 8h10" />
        </svg>
      );
    case "pr":
      return (
        <svg {...common}>
          <circle cx="4" cy="3.5" r="1.5" />
          <circle cx="4" cy="12.5" r="1.5" />
          <circle cx="12" cy="12.5" r="1.5" />
          <path d="M4 5v6M12 11V7c0-1.5-1-2.5-2.5-2.5H6" />
        </svg>
      );
    default:
      return null;
  }
}
