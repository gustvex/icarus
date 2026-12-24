// Um único caminho para "abrir este PR": a bolinha da árvore, a lista de PRs e a pesquisa geral chamam
// abrirPr(pr). Quem mostra o PR (o App) se inscreve com ouvirAbrirPr. Mudar o destino é mexer só nesses dois.
import type { Pr } from "./PrPanel";

type Ouvinte = (pr: Pr) => void;
const ouvintes = new Set<Ouvinte>();

/** Mostra o PR no app. `pr` é um item da resposta de `github_prs`. */
export function abrirPr(pr: Pr): void {
  ouvintes.forEach((ouvinte) => ouvinte(pr));
}

/** Inscreve quem mostra o PR. Devolve a função que cancela a inscrição. */
export function ouvirAbrirPr(ouvinte: Ouvinte): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}
