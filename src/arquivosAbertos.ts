import { invoke } from "@tauri-apps/api/core";

export type Aberto = { path: string; name: string; content: string; saved: string };
export type Conflito = "alterado" | "apagado";
export type EscolhaConflito = "minha" | "disco" | "cancelar";

export type Gravacao =
  | { tipo: "salvo"; conteudo: string }
  /** O usuário ficou com o disco; `null` quando o arquivo não existe mais. */
  | { tipo: "disco"; conteudo: string | null }
  | { tipo: "cancelado" }
  | { tipo: "erro"; mensagem: string };

export const naoSalvos = <T extends Aberto>(files: T[]): T[] => files.filter((f) => f.content !== f.saved);

/** Reconhece os erros de conflito de `write_file` (veja `gravar` no Rust). */
function conflitoDe(erro: unknown): Conflito | null {
  if (erro === "conflito:alterado") return "alterado";
  if (erro === "conflito:apagado") return "apagado";
  return null;
}

async function lerDisco(path: string, conflito: Conflito): Promise<string | null> {
  try {
    return await invoke<string>("read_file", { path });
  } catch (e) {
    if (conflito === "apagado") return null;
    throw e;
  }
}

/** Salva sem passar por cima do disco: se ele mudou desde a leitura, pergunta o que fazer. */
export async function gravarArquivo(
  file: Aberto,
  perguntar: (conflito: Conflito) => Promise<EscolhaConflito>,
): Promise<Gravacao> {
  const { path, content } = file;
  try {
    try {
      await invoke("write_file", { path, content, expected: file.saved });
    } catch (e) {
      const conflito = conflitoDe(e);
      if (!conflito) throw e;
      const escolha = await perguntar(conflito);
      if (escolha === "cancelar") return { tipo: "cancelado" };
      if (escolha === "disco") return { tipo: "disco", conteudo: await lerDisco(path, conflito) };
      await invoke("write_file", { path, content, expected: null });
    }
    return { tipo: "salvo", conteudo: content };
  } catch (e) {
    return { tipo: "erro", mensagem: String(e) };
  }
}
