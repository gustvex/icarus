// Ícones do design v1 (design-v1/icones, base Lucide, licença ISC).
// Gerado a partir dos SVGs; para trocar um desenho, regere a partir da pasta icones.
import { createElement, type CSSProperties } from "react";

type Shape = { t: "path" | "circle" | "line"; a: Record<string, string | number> };

const SHAPES: Record<DesignIconName, Shape[]> = {
  "buscar": [
    { t: "path", a: {"d":"m21 21-4.34-4.34"} },
    { t: "circle", a: {"cx":11,"cy":11,"r":8} },
  ],
  "atualizar": [
    { t: "path", a: {"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"} },
    { t: "path", a: {"d":"M21 3v5h-5"} },
    { t: "path", a: {"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"} },
    { t: "path", a: {"d":"M8 16H3v5"} },
  ],
  "git-branches": [
    { t: "path", a: {"d":"M15 6a9 9 0 0 0-9 9V3"} },
    { t: "circle", a: {"cx":18,"cy":6,"r":3} },
    { t: "circle", a: {"cx":6,"cy":18,"r":3} },
  ],
  "git-modificado": [
    { t: "path", a: {"d":"M12.659 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v9.34"} },
    { t: "path", a: {"d":"M14 2v5a1 1 0 0 0 1 1h5"} },
    { t: "path", a: {"d":"M10.378 12.622a1 1 0 0 1 3 3.003L8.36 20.637a2 2 0 0 1-.854.506l-2.867.837a.5.5 0 0 1-.62-.62l.836-2.869a2 2 0 0 1 .506-.853z"} },
  ],
  "git-novo": [
    { t: "path", a: {"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"} },
    { t: "path", a: {"d":"M14 2v5a1 1 0 0 0 1 1h5"} },
    { t: "path", a: {"d":"M9 15h6"} },
    { t: "path", a: {"d":"M12 18v-6"} },
  ],
  "git-apagado": [
    { t: "path", a: {"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"} },
    { t: "path", a: {"d":"M14 2v5a1 1 0 0 0 1 1h5"} },
    { t: "path", a: {"d":"M9 15h6"} },
  ],
  "ok": [
    { t: "circle", a: {"cx":12,"cy":12,"r":10} },
    { t: "path", a: {"d":"m16 9-5.5 5.5L8 12"} },
  ],
  "commit": [
    { t: "circle", a: {"cx":12,"cy":12,"r":3} },
    { t: "line", a: {"x1":3,"x2":9,"y1":12,"y2":12} },
    { t: "line", a: {"x1":15,"x2":21,"y1":12,"y2":12} },
  ],
  "enviar": [
    { t: "path", a: {"d":"m5 12 7-7 7 7"} },
    { t: "path", a: {"d":"M12 19V5"} },
  ],
  "pr-aberto": [
    { t: "circle", a: {"cx":18,"cy":18,"r":3} },
    { t: "circle", a: {"cx":6,"cy":6,"r":3} },
    { t: "path", a: {"d":"M13 6h3a2 2 0 0 1 2 2v7"} },
    { t: "line", a: {"x1":6,"x2":6,"y1":9,"y2":21} },
  ],
  "pr-rascunho": [
    { t: "circle", a: {"cx":18,"cy":18,"r":3} },
    { t: "circle", a: {"cx":6,"cy":6,"r":3} },
    { t: "path", a: {"d":"M18 6V5"} },
    { t: "path", a: {"d":"M18 11v-1"} },
    { t: "line", a: {"x1":6,"x2":6,"y1":9,"y2":21} },
  ],
  "pr-mesclado": [
    { t: "circle", a: {"cx":18,"cy":18,"r":3} },
    { t: "circle", a: {"cx":6,"cy":6,"r":3} },
    { t: "path", a: {"d":"M6 21V9a9 9 0 0 0 9 9"} },
  ],
  "abrir-externo": [
    { t: "path", a: {"d":"M15 3h6v6"} },
    { t: "path", a: {"d":"M10 14 21 3"} },
    { t: "path", a: {"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"} },
  ],
  "fechar": [
    { t: "path", a: {"d":"M18 6 6 18"} },
    { t: "path", a: {"d":"m6 6 12 12"} },
  ],
  "duplicar": [
    { t: "path", a: {"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"} },
  ],
  "renomear": [
    { t: "path", a: {"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"} },
    { t: "path", a: {"d":"m15 5 4 4"} },
  ],
  "excluir": [
    { t: "path", a: {"d":"M10 11v6"} },
    { t: "path", a: {"d":"M14 11v6"} },
    { t: "path", a: {"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"} },
    { t: "path", a: {"d":"M3 6h18"} },
    { t: "path", a: {"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"} },
  ],
  "importar": [
    { t: "path", a: {"d":"M12 15V3"} },
    { t: "path", a: {"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"} },
    { t: "path", a: {"d":"m7 10 5 5 5-5"} },
  ],
  "exportar": [
    { t: "path", a: {"d":"M12 3v12"} },
    { t: "path", a: {"d":"m17 8-5-5-5 5"} },
    { t: "path", a: {"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"} },
  ],
  "aviso": [
    { t: "path", a: {"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"} },
    { t: "path", a: {"d":"M12 9v4"} },
    { t: "path", a: {"d":"M12 17h.01"} },
  ],
  "aplicar": [
    { t: "path", a: {"d":"M20 6 9 17l-5-5"} },
  ],
};

export type DesignIconName = "buscar" | "atualizar" | "git-branches" | "git-modificado" | "git-novo" | "git-apagado" | "ok" | "commit" | "enviar" | "pr-aberto" | "pr-rascunho" | "pr-mesclado" | "abrir-externo" | "fechar" | "duplicar" | "renomear" | "excluir" | "importar" | "exportar" | "aviso" | "aplicar";

/** Ícone de linha na grade de 24 px. Em 16 px o traço vira 2 na grade (cerca de 1,33 px real). */
export function DesignIcon({
  name,
  size = 16,
  className,
  style,
}: {
  name: DesignIconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const stroke = size <= 16 ? 2 : 1.5;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `design-icon ${className}` : "design-icon"}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name].map((s, i) => createElement(s.t, { key: i, ...s.a }))}
    </svg>
  );
}
