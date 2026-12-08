// Small SVG chart kit for the dashboard and reports. No library: plain SVG prints cleanly and works offline.
// Specs follow the data-viz method: thin marks (bars <= 24px, 4px rounded data-ends square at the baseline),
// 2px surface gaps between touching fills, hairline solid grid, selective direct labels, text in ink tokens
// (never the series colour), and a hover/focus tooltip on every mark.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

/** Categorical slots, fixed order (validated on the white surface: worst adjacent CVD ΔE 9.1).
 *  Slots 3 and 4 are below 3:1 contrast on white, so wherever they appear the values are also shown as text. */
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100'] as const;
/** De-emphasis grey: for an inactive class (e.g. withdrawn), never a ninth series. */
export const NEUTRAL = '#c3c2b7';
const INK = { primary: '#141414', secondary: '#52514e', muted: '#898781', grid: '#ebeae6', axis: '#c3c2b7', track: '#f2f1ee' };

const fmtInt = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K` : n.toLocaleString('en-GB'));

/** Width of the chart's box, so text stays a fixed size however wide the card is. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Clean axis ticks: 0 and 3–5 round steps up to at least `max`. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && (mag >= 1 ? Number.isInteger(s) : true)) ?? mag * 10;
  const s = Math.max(1, step);
  const ticks: number[] = [];
  for (let v = 0; v < max + s; v += s) ticks.push(v);
  return ticks;
}

/** Column path with a 4px rounded top and a square base. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
/** Horizontal bar path with a 4px rounded right end and a square start. */
function barPath(x: number, y: number, w: number, h: number, roundEnd = true) {
  const r = roundEnd ? Math.min(4, h / 2, w) : 0;
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

// ── Tooltip ─────────────────────────────────────────────────────────

interface Tip { x: number; y: number; body: ReactNode; side: '' | 'left' | 'right' }

/** Tooltip positioned inside `wrap` (the chart's own box, which is position: relative). */
function useTip(wrap: RefObject<HTMLElement | null>) {
  const [tip, setTip] = useState<Tip | null>(null);
  /** Show at the pointer, or at the mark's centre for keyboard focus. */
  const show = (e: { clientX?: number; clientY?: number; currentTarget: Element }, body: ReactNode) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    let x = e.clientX, y = e.clientY;
    if (x === undefined || y === undefined || (x === 0 && y === 0)) {
      const r = e.currentTarget.getBoundingClientRect();
      x = r.left + r.width / 2; y = r.top;
    }
    const px = x - box.left;
    // Near either edge, anchor the tooltip to that side so it never runs out of the card.
    const side = px < box.width * 0.25 ? 'left' : px > box.width * 0.75 ? 'right' : '';
    setTip({ x: px, y: y - box.top, body, side });
  };
  const hide = () => setTip(null);
  const node = tip && (
    <div className={`chart-tip ${tip.side}`} role="status" style={{ left: tip.x, top: tip.y }}>{tip.body}</div>
  );
  return { show, hide, node };
}

function TipRow({ color, label, value, line = false }: { color: string; label: string; value: string; line?: boolean }) {
  return (
    <div className="tip-row">
      <span className={line ? 'key line' : 'key'} style={{ background: color }} />
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// ── Column chart (one series over ordered categories, e.g. weeks) ────

export interface Datum { label: string; value: number; detail?: string }

export function ColumnChart({ data, height = 200, color = SERIES[0], unit = '', ariaLabel, labelEvery, mark = 'peak-latest' }: {
  data: Datum[]; height?: number; color?: string; unit?: string; ariaLabel: string; labelEvery?: number;
  /** Which columns carry a value label: the peak and the latest (time series), or the peak only. */
  mark?: 'peak-latest' | 'peak';
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTip(ref);
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 18, right: 4, bottom: 24, left: 34 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const ticks = niceTicks(Math.max(...data.map((d) => d.value), 0));
  const top = ticks.at(-1)!;
  const band = data.length ? innerW / data.length : 0;
  const bw = Math.min(24, band * 0.62);
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;
  const every = labelEvery ?? Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56))));
  // Selective direct labels: never a number on every column.
  const peak = data.reduce((m, d, i) => (d.value > data[m].value ? i : m), 0);
  const labelled = new Set((mark === 'peak' ? [peak] : [peak, data.length - 1]).filter((i) => data[i]?.value > 0));

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`} className="fluid" role="img" aria-label={ariaLabel}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? INK.axis : INK.grid} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="axis">{fmtInt(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = pad.left + band * i + band / 2;
            const h = Math.max(0, y(0) - y(d.value));
            return (
              <g key={d.label + i}>
                {h > 0 && <path d={columnPath(cx - bw / 2, y(d.value), bw, h)} fill={color} opacity={hover === null || hover === i ? 1 : 0.55} />}
                {labelled.has(i) && <text x={cx} y={y(d.value) - 6} textAnchor="middle" className="value">{fmtInt(d.value)}</text>}
                {i % every === (data.length - 1) % every && <text x={cx} y={height - 6} textAnchor="middle" className="axis">{d.label}</text>}
                <rect x={pad.left + band * i} y={pad.top} width={band} height={innerH} fill="transparent" tabIndex={0}
                  aria-label={`${d.detail ?? d.label}: ${d.value}${unit}`}
                  onPointerMove={(e) => { setHover(i); tip.show(e, <TipRow color={color} label={d.detail ?? d.label} value={`${fmtInt(d.value)}${unit}`} />); }}
                  onFocus={(e) => { setHover(i); tip.show(e, <TipRow color={color} label={d.detail ?? d.label} value={`${fmtInt(d.value)}${unit}`} />); }}
                  onPointerLeave={() => { setHover(null); tip.hide(); }} onBlur={() => { setHover(null); tip.hide(); }} />
              </g>
            );
          })}
        </svg>
      )}
      {tip.node}
    </div>
  );
}

// ── Horizontal bar chart (one series, named categories, value at the tip) ──

export function BarChart({ data, color = SERIES[0], unit = '', ariaLabel, onSelect, emptyText = 'Nothing to show yet.', format = fmtInt }: {
  data: Datum[]; color?: string; unit?: string; ariaLabel: string; onSelect?: (i: number) => void; emptyText?: string;
  format?: (n: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTip(ref);
  const [hover, setHover] = useState<number | null>(null);
  const row = 30, bh = 14;
  const labelW = Math.min(180, Math.max(90, width * 0.34));
  const valueW = 44;
  const innerW = Math.max(0, width - labelW - valueW);
  const max = Math.max(...data.map((d) => d.value), 1);
  const height = data.length * row;

  return (
    <div ref={ref} className="chart">
      {!data.length && <div className="chart-empty">{emptyText}</div>}
      {width > 0 && data.length > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`} className="fluid" role="img" aria-label={ariaLabel}>
          <line x1={labelW} x2={labelW} y1={0} y2={height} stroke={INK.axis} strokeWidth={1} shapeRendering="crispEdges" />
          {data.map((d, i) => {
            const y0 = i * row + (row - bh) / 2;
            const w = (d.value / max) * innerW;
            const body = <TipRow color={color} label={d.detail ?? d.label} value={`${format(d.value)}${unit}`} />;
            return (
              <g key={d.label + i} style={{ cursor: onSelect ? 'pointer' : undefined }}>
                <text x={labelW - 10} y={i * row + row / 2} dy="0.32em" textAnchor="end" className="label">
                  {d.label.length > 26 ? `${d.label.slice(0, 25)}…` : d.label}
                </text>
                {w > 0 && <path d={barPath(labelW, y0, w, bh)} fill={color} opacity={hover === null || hover === i ? 1 : 0.55} />}
                <text x={labelW + w + 8} y={i * row + row / 2} dy="0.32em" className="value">{format(d.value)}</text>
                <rect x={0} y={i * row} width={width} height={row} fill="transparent" tabIndex={0}
                  aria-label={`${d.label}: ${d.value}${unit}`}
                  onClick={() => onSelect?.(i)} onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(i); }}
                  onPointerMove={(e) => { setHover(i); tip.show(e, body); }} onFocus={(e) => { setHover(i); tip.show(e, body); }}
                  onPointerLeave={() => { setHover(null); tip.hide(); }} onBlur={() => { setHover(null); tip.hide(); }} />
              </g>
            );
          })}
        </svg>
      )}
      {tip.node}
    </div>
  );
}

// ── Stacked horizontal bars (parts of each row's total, e.g. score components) ──

export interface StackRow { label: string; parts: number[]; total: number }

export function StackedBars({ rows, series, max = 100, ariaLabel, totalLabel = 'Total' }: {
  rows: StackRow[]; series: string[]; max?: number; ariaLabel: string; totalLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTip(ref);
  const [hover, setHover] = useState<number | null>(null);
  const row = 30, bh = 14, gap = 2;
  const labelW = Math.min(170, Math.max(90, width * 0.3));
  const valueW = 44;
  const innerW = Math.max(0, width - labelW - valueW);
  const height = rows.length * row + 22;
  const ticks = [0, 25, 50, 75, 100].filter((t) => t <= max);
  const x = (v: number) => labelW + (v / max) * innerW;

  return (
    <div>
      <Legend items={series.map((s, i) => ({ label: s, color: SERIES[i] }))} />
      <div ref={ref} className="chart">
        {width > 0 && (
          <svg viewBox={`0 0 ${width} ${height}`} className="fluid" role="img" aria-label={ariaLabel}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={0} y2={rows.length * row} stroke={t === 0 ? INK.axis : INK.grid} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={x(t)} y={height - 6} textAnchor="middle" className="axis">{t}</text>
              </g>
            ))}
            {rows.map((r, i) => {
              let at = 0;
              const lastPart = r.parts.reduce((last, p, j) => (p > 0 ? j : last), -1);
              const body = (
                <>
                  <div className="tip-head">{r.label}</div>
                  {r.parts.map((p, j) => <TipRow key={j} color={SERIES[j]} label={series[j]} value={p.toFixed(1)} />)}
                  <div className="tip-row total"><span className="key" /><strong>{r.total.toFixed(1)}</strong><span>{totalLabel}</span></div>
                </>
              );
              return (
                <g key={r.label + i}>
                  <text x={labelW - 10} y={i * row + row / 2} dy="0.32em" textAnchor="end" className="label">
                    {r.label.length > 24 ? `${r.label.slice(0, 23)}…` : r.label}
                  </text>
                  {r.parts.map((p, j) => {
                    const w = (p / max) * innerW;
                    const x0 = x(at);
                    at += p;
                    // 2px surface gap between touching segments; only the last segment gets the rounded end.
                    const drawW = j < lastPart ? Math.max(0, w - gap) : w;
                    return drawW > 0 && (
                      <path key={j} d={barPath(x0, i * row + (row - bh) / 2, drawW, bh, j === lastPart)} fill={SERIES[j]}
                        opacity={hover === null || hover === i ? 1 : 0.55} />
                    );
                  })}
                  <text x={x(at) + 8} y={i * row + row / 2} dy="0.32em" className="value">{r.total.toFixed(1)}</text>
                  <rect x={0} y={i * row} width={width} height={row} fill="transparent" tabIndex={0}
                    aria-label={`${r.label}: ${r.parts.map((p, j) => `${series[j]} ${p.toFixed(1)}`).join(', ')}, ${totalLabel.toLowerCase()} ${r.total.toFixed(1)}`}
                    onPointerMove={(e) => { setHover(i); tip.show(e, body); }} onFocus={(e) => { setHover(i); tip.show(e, body); }}
                    onPointerLeave={() => { setHover(null); tip.hide(); }} onBlur={() => { setHover(null); tip.hide(); }} />
                </g>
              );
            })}
          </svg>
        )}
        {tip.node}
      </div>
    </div>
  );
}

// ── Share bar (part-to-whole in one bar, with counts in the legend) ──

export function ShareBar({ parts, ariaLabel, emptyText = 'Nothing to show yet.' }: {
  parts: { label: string; value: number; color: string }[]; ariaLabel: string; emptyText?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const tip = useTip(wrap);
  const total = parts.reduce((n, p) => n + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  /** Whole percent; a small share reads "<1" (never "0") and a share short of all reads ">99" (never "100"). */
  const pct = (v: number) => {
    const p = total ? (v / total) * 100 : 0;
    return p > 0 && p < 1 ? '<1' : p > 99 && p < 100 ? '>99' : String(Math.round(p));
  };
  return (
    <div>
      {total === 0 ? <div className="chart-empty">{emptyText}</div> : (
        <div ref={wrap} className="chart share" role="img" aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
          {shown.map((p, i) => (
            <span key={p.label} tabIndex={0} aria-label={`${p.label}: ${p.value} (${pct(p.value)}%)`}
              style={{ flexGrow: p.value, background: p.color, borderRadius: `${i === 0 ? 4 : 0}px ${i === shown.length - 1 ? 4 : 0}px ${i === shown.length - 1 ? 4 : 0}px ${i === 0 ? 4 : 0}px` }}
              onPointerMove={(e) => tip.show(e, <TipRow color={p.color} label={p.label} value={`${p.value} · ${pct(p.value)}%`} />)}
              onFocus={(e) => tip.show(e, <TipRow color={p.color} label={p.label} value={`${p.value} · ${pct(p.value)}%`} />)}
              onPointerLeave={tip.hide} onBlur={tip.hide} />
          ))}
          {tip.node}
        </div>
      )}
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color, value: total ? `${p.value} · ${pct(p.value)}%` : String(p.value) }))} stacked />
    </div>
  );
}

// ── Legend, sparkline, stat tile ────────────────────────────────────

export function Legend({ items, stacked }: { items: { label: string; color: string; value?: string }[]; stacked?: boolean }) {
  return (
    <ul className={`legend ${stacked ? 'stacked' : ''}`}>
      {items.map((it) => (
        <li key={it.label}>
          <span className="swatch" style={{ background: it.color }} />
          <span>{it.label}</span>
          {it.value !== undefined && <strong>{it.value}</strong>}
        </li>
      ))}
    </ul>
  );
}

/** 2px trend line with a soft wash and the latest point marked. */
export function Sparkline({ values, color = SERIES[0], width = 120, height = 34 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [3 + (i / (values.length - 1)) * (width - 8), height - 4 - (v / max) * (height - 10)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const [lx, ly] = pts.at(-1)!;
  return (
    <svg width={width} height={height} aria-hidden className="sparkline">
      <path d={`${line}L${lx},${height - 2}L${pts[0][0]},${height - 2}Z`} fill={color} opacity={0.1} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill={color} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

export function StatTile({ label, value, note, trend, href }: { label: string; value: number | string; note?: ReactNode; trend?: number[]; href?: string }) {
  const body = (
    <>
      <div className="k">{label}</div>
      <div className="kpi-row">
        <div className="v">{typeof value === 'number' ? value.toLocaleString('en-GB') : value}</div>
        {trend && <Sparkline values={trend} />}
      </div>
      {note && <div className="note">{note}</div>}
    </>
  );
  return href ? <a className="stat kpi" href={href}>{body}</a> : <div className="stat kpi">{body}</div>;
}

export function ChartCard({ title, subtitle, children, action, className = '' }: { title: string; subtitle?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={`card chart-card ${className}`}>
      <div className="card-head" style={{ marginBottom: 12 }}>
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ── Target bar (yours vs a minimum) ──────────────────────────────────

/** Status colours: only where colour means pass/fail, and always with an icon and a label. */
const STATUS = { good: '#0ca30c', critical: '#d03b3b' };

/** One requirement: the applicant's value as a bar, the minimum as a marker, and a pass/fail label. */
export function TargetBar({ label, yours, required, max, yoursText, requiredText }: {
  label: string; yours: number; required: number; max: number; yoursText: string; requiredText: string;
}) {
  const met = yours >= required;
  const pos = (v: number) => `${Math.min(100, Math.max(0, (v / Math.max(max, 0.0001)) * 100))}%`;
  return (
    <div className="target" role="group" aria-label={`${label}: yours ${yoursText}, minimum ${requiredText}, ${met ? 'meets' : 'below'} the minimum`}>
      <div className="target-head">
        <span className="label">{label}</span>
        <span className={`badge ${met ? 'ok' : 'bad'}`}>{met ? '✓ Meets' : '✗ Below minimum'}</span>
      </div>
      <div className="target-track">
        {yours > 0 && <span className="fill" style={{ width: pos(yours), background: met ? STATUS.good : STATUS.critical }} />}
        {required > 0 && <span className="tick" style={{ left: pos(required) }} />}
      </div>
      <div className="target-foot">
        <span>Yours: <strong>{yoursText}</strong></span>
        <span>Minimum: <strong>{requiredText}</strong></span>
      </div>
    </div>
  );
}
