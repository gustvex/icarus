import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";

type RateWindow = { used_percentage?: number; resets_at?: number | string };
/** Só os limites de uso são lidos; conta e outros dados do arquivo não aparecem na tela. */
type ClaudeUsage = { rate_limits?: { five_hour?: RateWindow; seven_day?: RateWindow } };
/** Amostra do histórico: t em segundos; percentuais já usados (não restantes). */
type Sample = { t: number; five_hour: number; seven_day: number };
type Range = "dia" | "semana";

const NO_DATA = "Envie uma mensagem num terminal do Claude aberto pelo Icarus para ver o uso.";
const POLL_MS = 30000;
/** Acima desse intervalo sem amostras a linha é interrompida (o Claude não estava em uso). */
const GAP_SECS = 2 * 3600;
const RANGE_SECS: Record<Range, number> = { dia: 24 * 3600, semana: 7 * 24 * 3600 };
const RANGE_LABEL: Record<Range, string> = { dia: "24 h", semana: "7 dias" };

// Geometria do gráfico (unidades do viewBox).
const W = 300;
const H = 150;
const PL = 34;
const PR = 10;
const PT = 10;
const PB = 22;
const PLOT_W = W - PL - PR;
const PLOT_H = H - PT - PB;

function useClaudeUsage() {
  const [usage, setUsage] = useState<ClaudeUsage | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await invoke<string>("claude_usage");
      setUsage(raw.trim() ? (JSON.parse(raw) as ClaudeUsage) : null);
    } catch {
      setUsage(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  return { usage, loading, load };
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function sessionLeft(usage: ClaudeUsage | null): number | null {
  const used = usage?.rate_limits?.five_hour?.used_percentage;
  return typeof used === "number" ? clampPct(100 - used) : null;
}

/** Converte o horário de redefinição (segundos, milissegundos ou texto ISO) em milissegundos. */
function resetMs(value: number | string | undefined): number | null {
  if (value === undefined) return null;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function resetText(value: number | string | undefined): string {
  const ms = resetMs(value);
  if (ms === null) return "";
  const left = ms - Date.now();
  if (left <= 0) return "Redefinido";
  const mins = Math.floor(left / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  return days > 0
    ? `Redefinição em ${days} d ${hours} h`
    : `Redefinição em ${hours} h ${minutes} min`;
}

/** Lê o histórico em JSONL; linhas corrompidas são ignoradas. */
function parseHistory(raw: string): Sample[] {
  const out: Sample[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line) as Record<string, unknown>;
      if (
        typeof v.t === "number" &&
        typeof v.five_hour === "number" &&
        typeof v.seven_day === "number"
      ) {
        out.push({ t: v.t, five_hour: v.five_hour, seven_day: v.seven_day });
      }
    } catch {
      // linha inválida: segue para a próxima
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

const fmtHour = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fmtDay = (t: number) =>
  new Date(t * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const fmtDateTime = (t: number) =>
  new Date(t * 1000).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Os oito raios da marca, desenhados à mão; os pares alternam o tamanho. */
function ClaudeRays() {
  return (
    <g stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const r2 = i % 2 ? 8.2 : 9.2;
        return (
          <line
            key={i}
            x1={12 + 3 * Math.cos(a)}
            y1={12 + 3 * Math.sin(a)}
            x2={12 + r2 * Math.cos(a)}
            y2={12 + r2 * Math.sin(a)}
          />
        );
      })}
    </g>
  );
}

export function ClaudeMark({ size = 16, color = "var(--warning)" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ color, flexShrink: 0 }}>
      <ClaudeRays />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 11.5A8 8 0 1 0 18.3 16" />
      <path d="M20 5v6.5h-6.5" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5V4.5" />
      <path d="M4 19.5h16" />
      <path d="M7.5 15.5l3.5-4 3 2.5 4.5-6" />
    </svg>
  );
}

function UsageRow({
  label,
  win,
  kind,
}: {
  label: string;
  win: RateWindow | undefined;
  kind: "session" | "week";
}) {
  if (!win || typeof win.used_percentage !== "number") {
    return (
      <div className="usage-row">
        <div className="usage-line">
          <span className="usage-pct">—</span>
          <span className="muted small">{label}: sem dados ainda</span>
        </div>
      </div>
    );
  }
  const left = clampPct(100 - win.used_percentage);
  return (
    <div className="usage-row">
      <div className="usage-line">
        <span className="usage-pct">{left}%</span>
        <span className="muted">{label}</span>
      </div>
      <div className="usage-reset muted small">{resetText(win.resets_at)}</div>
      <div className="usage-bar">
        <div className={`usage-fill ${kind}`} style={{ width: `${left}%` }} />
      </div>
    </div>
  );
}

function UsageChart() {
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [range, setRange] = useState<Range>("dia");
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    invoke<string>("claude_usage_history")
      .then((raw) => {
        if (alive) setSamples(parseHistory(raw));
      })
      .catch(() => {
        if (alive) setSamples([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const end = useMemo(() => Math.floor(Date.now() / 1000), [samples, range]);
  const start = end - RANGE_SECS[range];
  const visible = useMemo(
    () => (samples ?? []).filter((s) => s.t >= start && s.t <= end),
    [samples, start, end],
  );

  const xOf = (t: number) => PL + ((t - start) / RANGE_SECS[range]) * PLOT_W;
  /** Mostra o restante (100 - usado), como as linhas da lista acima. */
  const yOf = (remaining: number) => PT + (1 - remaining / 100) * PLOT_H;

  const pathFor = (key: "five_hour" | "seven_day") => {
    let d = "";
    let prev: Sample | null = null;
    for (const s of visible) {
      const x = xOf(s.t).toFixed(1);
      const y = yOf(100 - s[key]).toFixed(1);
      d += prev === null || s.t - prev.t > GAP_SECS ? `M${x} ${y}` : `L${x} ${y}`;
      prev = s;
    }
    return d;
  };

  const changeRange = (next: Range) => {
    setRange(next);
    setHover(null);
  };

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * W;
    if (vx < PL || vx > W - PR) {
      setHover(null);
      return;
    }
    const t = start + ((vx - PL) / PLOT_W) * RANGE_SECS[range];
    let best = 0;
    for (let i = 1; i < visible.length; i++) {
      if (Math.abs(visible[i].t - t) < Math.abs(visible[best].t - t)) best = i;
    }
    setHover(best);
  };

  const ticks = [0, 1, 2, 3, 4].map((i) => start + (i * RANGE_SECS[range]) / 4);
  const hs = hover !== null ? visible[hover] ?? null : null;
  const hx = hs ? xOf(hs.t) : 0;

  return (
    <div className="usage-chart">
      <div className="usage-range-row">
        {(["dia", "semana"] as Range[]).map((r) => (
          <button
            key={r}
            type="button"
            className={`usage-range${range === r ? " on" : ""}`}
            aria-pressed={range === r}
            onClick={() => changeRange(r)}
          >
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>

      {samples === null && <p className="usage-empty">Carregando histórico…</p>}
      {samples !== null && samples.length === 0 && <p className="usage-empty">{NO_DATA}</p>}
      {samples !== null && samples.length > 0 && visible.length === 0 && (
        <p className="usage-empty">
          Sem amostras {range === "dia" ? "nas últimas 24 h" : "nos últimos 7 dias"}.
        </p>
      )}

      {visible.length > 0 && (
        <div className="usage-plot">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="usage-svg"
            role="img"
            aria-label="Histórico de uso do Claude"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {[0, 50, 100].map((v) => (
              <g key={v}>
                <line className="usage-grid" x1={PL} x2={W - PR} y1={yOf(v)} y2={yOf(v)} />
                <text x={PL - 6} y={yOf(v) + 3} textAnchor="end">
                  {v}%
                </text>
              </g>
            ))}
            {ticks.map((t, i) => (
              <text
                key={i}
                x={xOf(t)}
                y={H - 6}
                textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}
              >
                {range === "dia" ? fmtHour(t) : fmtDay(t)}
              </text>
            ))}
            <path className="usage-series session" d={pathFor("five_hour")} />
            <path className="usage-series week" d={pathFor("seven_day")} />
            {hs && (
              <g>
                <line className="usage-cursor" x1={hx} x2={hx} y1={PT} y2={PT + PLOT_H} />
                <circle className="usage-dot session" cx={hx} cy={yOf(100 - hs.five_hour)} r={3} />
                <circle className="usage-dot week" cx={hx} cy={yOf(100 - hs.seven_day)} r={3} />
              </g>
            )}
          </svg>
          {hs && (
            <div
              className="usage-tip"
              style={{ left: `${Math.min(82, Math.max(18, (hx / W) * 100))}%` }}
            >
              <strong>{fmtDateTime(hs.t)}</strong>
              <span>Sessão restante: {Math.round(100 - hs.five_hour)}%</span>
              <span>Semana restante: {Math.round(100 - hs.seven_day)}%</span>
            </div>
          )}
        </div>
      )}

      <div className="usage-legend">
        <span>
          <i className="ukey session" />
          Sessão restante
        </span>
        <span>
          <i className="ukey week" />
          Semana restante
        </span>
      </div>
    </div>
  );
}

function UsageView({
  usage,
  loading,
  onRefresh,
}: {
  usage: ClaudeUsage | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const [chart, setChart] = useState(false);
  const rl = usage?.rate_limits;

  return (
    <div className="usage">
      <div className="usage-head">
        <span className="usage-title">
          <ClaudeMark size={18} />
          <strong>Claude</strong>
        </span>
        <span className="usage-actions">
          <button
            type="button"
            className="usage-icon"
            title="Atualizar"
            aria-label="Atualizar uso"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshIcon />
          </button>
          <button
            type="button"
            className={`usage-icon${chart ? " on" : ""}`}
            title="Histórico"
            aria-label="Mostrar histórico"
            aria-pressed={chart}
            onClick={() => setChart((c) => !c)}
          >
            <ChartIcon />
          </button>
        </span>
      </div>

      {chart ? (
        <UsageChart />
      ) : !rl ? (
        <p className="usage-empty">{NO_DATA}</p>
      ) : (
        <>
          <UsageRow label="Sessão restante" win={rl.five_hour} kind="session" />
          <UsageRow label="Por semana restante" win={rl.seven_day} kind="week" />
        </>
      )}
    </div>
  );
}

/** Cartão de uso da aba Claude. */
export function UsageCard() {
  const { usage, loading, load } = useClaudeUsage();
  return <UsageView usage={usage} loading={loading} onRefresh={load} />;
}

/** Anel de sessão no rodapé; ao clicar abre o cartão de uso logo acima. */
function weekLeft(usage: ClaudeUsage | null): number | null {
  const used = usage?.rate_limits?.seven_day?.used_percentage;
  return typeof used === "number" ? clampPct(100 - used) : null;
}

/** Cor do anel pela folga da sessão: verde a partir de 40%, âmbar a partir de 15%, vermelho abaixo. */
function bandOf(left: number | null): "ok" | "warn" | "low" | "none" {
  if (left === null) return "none";
  if (left >= 40) return "ok";
  if (left >= 15) return "warn";
  return "low";
}

/** Dica do anel: sessão e semana, cada uma com a porcentagem restante. */
function usageTip(left: number | null, week: number | null): string {
  const s = left === null ? "sem dados" : `${left}% restante`;
  const w = week === null ? "sem dados" : `${week}% restante`;
  return `Uso do Claude\nSessão de 5 horas: ${s}\nSemana: ${w}`;
}

export function UsageRing() {
  const { usage, loading, load } = useClaudeUsage();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ right: 8, bottom: 32 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !popRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && buttonRef.current) {
      const r = buttonRef.current.getBoundingClientRect();
      setPos({ right: window.innerWidth - r.right, bottom: window.innerHeight - r.top + 8 });
    }
    setOpen((o) => !o);
  };

  const left = sessionLeft(usage);
  const week = weekLeft(usage);
  const band = bandOf(left);
  const tip = usageTip(left, week);
  const R = 7.5;
  const C = 2 * Math.PI * R;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`usage-ring ${band}`}
        aria-label="Uso do Claude"
        aria-expanded={open}
        title={tip}
        onClick={toggle}
      >
        <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true">
          <circle className="usage-ring-track" cx={9} cy={9} r={R} fill="none" strokeWidth={2.2} />
          {left !== null && left > 0 && (
            <circle
              className="usage-ring-arc"
              cx={9}
              cy={9}
              r={R}
              fill="none"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeDasharray={`${(C * left) / 100} ${C}`}
              transform="rotate(-90 9 9)"
            />
          )}
        </svg>
        <span className="usage-ring-pct">{left === null ? "–" : `${left}%`}</span>
      </button>
      {open &&
        createPortal(
          <div ref={popRef} className="usage-popover" style={{ right: pos.right, bottom: pos.bottom }}>
            <UsageView usage={usage} loading={loading} onRefresh={load} />
          </div>,
          document.body,
        )}
    </>
  );
}
