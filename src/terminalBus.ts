import { listen } from "@tauri-apps/api/event";

// Recebe a saída de todos os terminais do Rust e entrega para quem estiver ouvindo.
// Guarda um histórico curto de cada sessão para o terminal não perder nada ao remontar.

type Sink = { data: (bytes: Uint8Array) => void; exit: () => void };
type History = { chunks: Uint8Array[]; size: number; exited: boolean };

const MAX_HISTORY = 1024 * 1024; // 1 MB por sessão
const sinks = new Map<string, Sink>();
const history = new Map<string, History>();

// Atividade de cada terminal: estado (trabalhando, parado, erro) e a última linha dos cartões.
export type Atividade = { ultimaSaida: number; ultimaLinha: string };
type Cauda = Atividade & { cauda: string };
const atividade = new Map<string, Cauda>();
const decoders = new Map<string, TextDecoder>();
const saidasComErro = new Map<string, boolean>();

// Sequências de controle (cor, cursor, título) saem do texto; sobra só o que se lê.
const CONTROLE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[@-Z\\-_]|[\x00-\x08\x0b-\x1f]/g;

function historyOf(id: string): History {
  let h = history.get(id);
  if (!h) {
    h = { chunks: [], size: 0, exited: false };
    history.set(id, h);
  }
  return h;
}

function registraSaida(id: string, bytes: Uint8Array) {
  let dec = decoders.get(id);
  if (!dec) {
    dec = new TextDecoder("utf-8");
    decoders.set(id, dec);
  }
  const texto = dec.decode(bytes, { stream: true }).replace(CONTROLE, "").replace(/\r/g, "");
  const a: Cauda = atividade.get(id) ?? { ultimaSaida: 0, ultimaLinha: "", cauda: "" };
  a.ultimaSaida = Date.now();
  a.cauda = (a.cauda + texto).slice(-600);
  const linhas = a.cauda
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (linhas.length > 0) a.ultimaLinha = linhas[linhas.length - 1];
  atividade.set(id, a);
}

/** Última saída (em ms) e última linha de texto do terminal. Sem saída ainda: 0 e vazio. */
export function atividadeDe(id: string): Atividade {
  const a = atividade.get(id);
  return a ? { ultimaSaida: a.ultimaSaida, ultimaLinha: a.ultimaLinha } : { ultimaSaida: 0, ultimaLinha: "" };
}

/** true quando o processo saiu com código diferente de zero; undefined se ainda não saiu. */
export function saiuComErro(id: string): boolean | undefined {
  return saidasComErro.get(id);
}

void listen<{ id: string; data: number[] }>("term-data", (e) => {
  const h = historyOf(e.payload.id);
  const bytes = new Uint8Array(e.payload.data);
  h.chunks.push(bytes);
  h.size += bytes.length;
  while (h.size > MAX_HISTORY && h.chunks.length > 1) {
    h.size -= h.chunks.shift()!.length;
  }
  registraSaida(e.payload.id, bytes);
  sinks.get(e.payload.id)?.data(bytes);
});

void listen<{ id: string; ok: boolean }>("term-status", (e) => {
  saidasComErro.set(e.payload.id, !e.payload.ok);
});

void listen<string>("term-exit", (e) => {
  historyOf(e.payload).exited = true;
  sinks.get(e.payload)?.exit();
});

export function subscribeTerm(id: string, sink: Sink): () => void {
  const h = historyOf(id);
  for (const chunk of h.chunks) sink.data(chunk);
  if (h.exited) sink.exit();
  sinks.set(id, sink);
  return () => {
    if (sinks.get(id) === sink) sinks.delete(id);
  };
}

export function forgetTerm(id: string) {
  sinks.delete(id);
  history.delete(id);
  atividade.delete(id);
  decoders.delete(id);
  saidasComErro.delete(id);
}
