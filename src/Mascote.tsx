/**
 * Ponto de encaixe do mascote de cada terminal (aba e cabeçalho). Ainda sem desenho:
 * o slot fica vazio e não ocupa espaço (ver `.mascote-slot:empty` em App.css).
 * Quando o design-v2 chegar, o desenho entra aqui.
 */
export function Mascote({ size = 16 }: { size?: number }) {
  return <span className="mascote-slot" style={{ width: size, height: size }} aria-hidden="true" />;
}
