import { listen } from "@tauri-apps/api/event";

// Recebe a saída de todos os terminais do Rust e entrega para quem estiver ouvindo.
// Guarda um histórico curto de cada sessão para o terminal não perder nada ao remontar.

type Sink = { data: (bytes: Uint8Array) => void; exit: () => void };
type History = { chunks: Uint8Array[]; size: number; exited: boolean };

const MAX_HISTORY = 1024 * 1024; // 1 MB por sessão
const sinks = new Map<string, Sink>();
const history = new Map<string, History>();

function historyOf(id: string): History {
  let h = history.get(id);
  if (!h) {
    h = { chunks: [], size: 0, exited: false };
    history.set(id, h);
  }
  return h;
}

void listen<{ id: string; data: number[] }>("term-data", (e) => {
  const h = historyOf(e.payload.id);
  const bytes = new Uint8Array(e.payload.data);
  h.chunks.push(bytes);
  h.size += bytes.length;
  while (h.size > MAX_HISTORY && h.chunks.length > 1) {
    h.size -= h.chunks.shift()!.length;
  }
  sinks.get(e.payload.id)?.data(bytes);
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
}
