import { useId, useState, type CSSProperties } from "react";
import "./Mascote.css";

// Mascotes do design-v2 (mascotes/mascote-<nome>.svg e -16.svg), desenhados em SVG puro.
// Geometria copiada dos arquivos do designer; o corpo metálico usa o mesmo gradiente deles.
// Olhos em grupos separados (.olhos-normal, .olhos-feliz, .olhos-erro) para trocar a expressão.

export type Forma =
  | "nuvem"
  | "quadrado-grafite"
  | "quadrado-champanhe"
  | "pentagono"
  | "hexagono"
  | "lua"
  | "estrela"
  | "triangulo";

export const FORMAS: readonly Forma[] = [
  "nuvem",
  "quadrado-grafite",
  "quadrado-champanhe",
  "pentagono",
  "hexagono",
  "lua",
  "estrela",
  "triangulo",
];

/** parado: flutua. trabalhando: olhos de um lado a outro. concluido: olhos em arco e pula. erro: olhos retos e treme. */
export type Estado = "parado" | "trabalhando" | "concluido" | "erro";

/** metal: 24 px ou mais, com gradiente e brilho. aba: silhueta clara, olhos escuros. traco: 16 px, linha na cor atual. */
export type Variante = "metal" | "aba" | "traco";

type Corpo =
  | { t: "path"; d: string }
  | { t: "polygon"; pts: string }
  | { t: "rect"; x: number; y: number; w: number; h: number; rx: number };

type Olho =
  | { t: "rect"; x: number; y: number; w: number; h: number; rx: number }
  | { t: "circle"; cx: number; cy: number; r: number }
  | { t: "path"; d: string; sw: number };

type Gradiente = "cromo" | "grafite" | "champanhe" | "aluminio";

type Desenho = {
  corpo: Corpo;
  gradiente: Gradiente;
  normal: Olho[];
  feliz: Olho[];
  erro: Olho[];
};

const R = (x: number, y: number, w: number, h: number, rx: number): Olho => ({ t: "rect", x, y, w, h, rx });
const P = (d: string, sw: number): Olho => ({ t: "path", d, sw });
const C = (cx: number, cy: number, r: number): Olho => ({ t: "circle", cx, cy, r });

// Olhos de expressão para cada forma (feliz = arco, erro = traço reto).
const DESENHOS: Record<Forma, Desenho> = {
  nuvem: {
    corpo: { t: "path", d: "M22 74 C10 74 8 58 18 54 C12 42 24 30 36 36 C40 22 60 20 66 34 C78 28 90 40 82 52 C94 56 90 74 78 74 Z" },
    gradiente: "cromo",
    normal: [R(34, 44, 8, 16, 4), R(54, 44, 8, 16, 4)],
    feliz: [P("M30 54 Q38 44 46 54", 4.5), P("M50 54 Q58 44 66 54", 4.5)],
    erro: [P("M28 53 H44", 4.5), P("M52 53 H68", 4.5)],
  },
  "quadrado-grafite": {
    corpo: { t: "rect", x: 14, y: 14, w: 68, h: 68, rx: 20 },
    gradiente: "grafite",
    normal: [R(28, 48, 14, 7, 3.5), R(54, 48, 14, 7, 3.5)],
    feliz: [P("M30 54 Q38 44 46 54", 4.5), P("M50 54 Q58 44 66 54", 4.5)],
    erro: [P("M28 53 H44", 4.5), P("M52 53 H68", 4.5)],
  },
  "quadrado-champanhe": {
    corpo: { t: "rect", x: 14, y: 14, w: 68, h: 68, rx: 20 },
    gradiente: "champanhe",
    normal: [P("M30 44 L37 56", 7), P("M66 44 L59 56", 7)],
    feliz: [P("M28 52 Q33.5 42 39 52", 4.5), P("M57 52 Q62.5 42 68 52", 4.5)],
    erro: [P("M28 52 H39", 4.5), P("M57 52 H68", 4.5)],
  },
  pentagono: {
    corpo: { t: "polygon", pts: "48,10 86,38 72,84 24,84 10,38" },
    gradiente: "aluminio",
    normal: [R(28, 48, 14, 7, 3.5), R(54, 48, 14, 7, 3.5)],
    feliz: [P("M29 54 Q35 44 41 54", 4.5), P("M55 54 Q61 44 67 54", 4.5)],
    erro: [P("M28 52 H42", 4.5), P("M54 52 H68", 4.5)],
  },
  hexagono: {
    corpo: { t: "polygon", pts: "48,12 82,31 82,65 48,84 14,65 14,31" },
    gradiente: "champanhe",
    normal: [R(34, 44, 8, 16, 4), R(54, 44, 8, 16, 4)],
    feliz: [P("M30 54 Q38 44 46 54", 4.5), P("M50 54 Q58 44 66 54", 4.5)],
    erro: [P("M28 53 H44", 4.5), P("M52 53 H68", 4.5)],
  },
  lua: {
    corpo: { t: "path", d: "M62 12 A38 38 0 1 0 84 66 A30 30 0 0 1 62 12 Z" },
    gradiente: "aluminio",
    normal: [R(28, 48, 14, 7, 3.5), R(54, 48, 14, 7, 3.5)],
    feliz: [P("M29 54 Q35 44 41 54", 4.5), P("M55 54 Q61 44 67 54", 4.5)],
    erro: [P("M28 52 H42", 4.5), P("M54 52 H68", 4.5)],
  },
  estrela: {
    corpo: { t: "polygon", pts: "48,8 57,33 84,34 62,50 70,76 48,62 26,76 34,50 12,34 39,33" },
    gradiente: "cromo",
    normal: [P("M34 42 L39 47 L46 38", 5.5), P("M50 38 L57 47 L62 42", 5.5)],
    feliz: [P("M36 46 Q41 40 46 46", 4.5), P("M50 46 Q55 40 60 46", 4.5)],
    erro: [P("M34 44 H44", 4.5), P("M52 44 H62", 4.5)],
  },
  triangulo: {
    corpo: { t: "polygon", pts: "48,14 84,78 12,78" },
    gradiente: "aluminio",
    normal: [C(36, 54, 5.5), C(60, 54, 5.5)],
    feliz: [P("M30 56 Q36 46 42 56", 4.5), P("M54 56 Q60 46 66 56", 4.5)],
    erro: [P("M31 54 H41", 4.5), P("M55 54 H65", 4.5)],
  },
};

const STOPS: Record<Gradiente, [number, string][]> = {
  cromo: [
    [0, "#fbfcfd"],
    [0.35, "#aeb4bd"],
    [0.5, "#f2f4f7"],
    [0.7, "#8c929b"],
    [1, "#5b616b"],
  ],
  grafite: [
    [0, "#5a5f69"],
    [0.5, "#30343b"],
    [1, "#1c1f25"],
  ],
  champanhe: [
    [0, "#f6efe0"],
    [0.4, "#c4b9a1"],
    [0.6, "#e9dfca"],
    [1, "#7f7562"],
  ],
  aluminio: [
    [0, "#e8eff7"],
    [0.4, "#97a8bc"],
    [0.6, "#cbd8e7"],
    [1, "#5f7086"],
  ],
};

type Pintura = {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeLinejoin?: "round";
};

function CorpoEl({ c, pintura }: { c: Corpo; pintura: Pintura }) {
  if (c.t === "path") return <path d={c.d} {...pintura} />;
  if (c.t === "polygon") return <polygon points={c.pts} {...pintura} />;
  return <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={c.rx} {...pintura} />;
}

function olhosEl(olhos: Olho[], cor: string) {
  return olhos.map((o, i) => {
    if (o.t === "rect") return <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} rx={o.rx} fill={cor} />;
    if (o.t === "circle") return <circle key={i} cx={o.cx} cy={o.cy} r={o.r} fill={cor} />;
    return (
      <path
        key={i}
        d={o.d}
        fill="none"
        stroke={cor}
        strokeWidth={o.sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  });
}

type Props = {
  forma?: Forma;
  /** Tamanho em px (lado do quadrado). Metal: 24 ou mais; aba: 20; traço: 16. */
  tamanho?: number;
  variante?: Variante;
  estado?: Estado;
  /** Texto para leitores de tela. Sem ele o mascote é decorativo. */
  titulo?: string;
};

/** Forma padrão de cada tipo de terminal: estrela para Claude, quadrado grafite para o zsh, hexágono para o orquestrador. */
export function formaPadrao(tipo: "claude" | "shell" | "orquestrador"): Forma {
  if (tipo === "shell") return "quadrado-grafite";
  if (tipo === "orquestrador") return "hexagono";
  return "estrela";
}

export function Mascote({ forma = "estrela", tamanho = 24, variante = "metal", estado = "parado", titulo }: Props) {
  // Ids únicos por instância: vários mascotes na mesma tela não podem dividir gradiente nem máscara.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Piscar com ciclo e atraso próprios de cada mascote, entre 5 e 8 s.
  const [piscada] = useState(() => ({ ciclo: 5 + Math.random() * 3, atraso: -Math.random() * 8 }));

  const d = DESENHOS[forma];
  const gid = `mg${uid}`;
  const cid = `mc${uid}`;
  const metal = variante === "metal";

  // Pintura do corpo e cor dos olhos por variante.
  const pintura =
    variante === "metal"
      ? { fill: `url(#${gid})`, stroke: `url(#${gid})`, strokeWidth: 6, strokeLinejoin: "round" as const }
      : variante === "aba"
        ? { fill: "#f8f7f7", stroke: "#f8f7f7", strokeWidth: 0 }
        : { fill: "none", stroke: "currentColor", strokeWidth: 7, strokeLinejoin: "round" as const };
  const corOlho = variante === "metal" ? "#f4f4f4" : variante === "aba" ? "#17181e" : "currentColor";

  const style = {
    "--k": 96 / tamanho,
    "--ciclo": `${piscada.ciclo}s`,
    "--atraso": `${piscada.atraso}s`,
  } as CSSProperties;

  return (
    <svg
      className="mascote"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 96 96"
      data-estado={estado}
      data-variante={variante}
      style={style}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      {metal && (
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            {STOPS[d.gradiente].map(([o, c]) => (
              <stop key={o} offset={o} stopColor={c} />
            ))}
          </linearGradient>
          <clipPath id={cid}>
            <CorpoEl c={d.corpo} pintura={{ fill: "#000", stroke: "none" }} />
          </clipPath>
        </defs>
      )}
      <g className="corpo">
        <CorpoEl c={d.corpo} pintura={pintura} />
        {metal && (
          <>
            <ellipse cx={38} cy={28} rx={16} ry={5} fill="#ffffff" fillOpacity={0.28} transform="rotate(-18 38 28)" />
            <g clipPath={`url(#${cid})`}>
              <rect className="brilho" x={-30} y={-10} width={22} height={120} fill="#ffffff" fillOpacity={0.25} transform="skewX(-18)" />
            </g>
          </>
        )}
        <g className="olhos olhos-normal">
          <g className="piscada">{olhosEl(d.normal, corOlho)}</g>
        </g>
        <g className="olhos olhos-feliz">{olhosEl(d.feliz, corOlho)}</g>
        <g className="olhos olhos-erro">{olhosEl(d.erro, corOlho)}</g>
      </g>
    </svg>
  );
}
