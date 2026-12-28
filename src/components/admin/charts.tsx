"use client";

// Small hand-drawn SVG charts for the admin, in Bredda's colours. One job each: a line for a level
// over time (active farmers), columns for counts per day (new farmers), grouped columns for two
// counts side by side (crossings and births). Hover or tap shows the day and its numbers; every
// chart also has a table for screen readers. Colours checked for colour-blind readers
// (#a24a30 and #d6a200: dataviz validator, all checks pass; the yellow is light, so it is always
// labelled and in the legend).
import { useEffect, useId, useMemo, useRef, useState } from "react";

export const SERIES = { main: "#a24a30", second: "#d6a200" } as const;
const GRID = "#ece4da";
const AXIS_TEXT = "#5d5049";

export type Point = { date: string; value: number };
export type Pair = { date: string; a: number; b: number };

const H = 220;
const PAD = { top: 12, right: 12, bottom: 26, left: 34 };
const IH = H - PAD.top - PAD.bottom;

/**
 * The chart's real width in pixels, so the SVG is drawn 1:1 and its 12 px labels stay 12 px on a
 * phone and on a wide screen (a fixed viewBox shrinks them). 640 until measured.
 */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, W: w, IW: w - PAD.left - PAD.right };
}

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const n = (v: number) => v.toLocaleString("en-NG");

/**
 * Clean y ticks, whole numbers only (these are counts: never 2.5 farmers): 0 and up to 4 steps of
 * 1, 2, 5, 10, 20, 50… above the largest value.
 */
function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(raw)));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

function Frame({ W, yTicks, top, labels, children, onLeave }: { W: number; yTicks: number[]; top: number; labels: { x: number; text: string }[]; children: React.ReactNode; onLeave: () => void }) {
  const y = (v: number) => PAD.top + IH - (v / top) * IH;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block touch-pan-y select-none" onMouseLeave={onLeave} aria-hidden>
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
          <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill={AXIS_TEXT}>
            {n(t)}
          </text>
        </g>
      ))}
      {labels.map((l, i) => (
        // The last date ends at the right edge instead of being cut by it.
        <text key={l.x} x={i === labels.length - 1 ? Math.min(l.x, W - PAD.right + 8) : l.x} y={H - 6} textAnchor={i === labels.length - 1 ? "end" : "middle"} fontSize={12} fill={AXIS_TEXT}>
          {l.text}
        </text>
      ))}
      {children}
    </svg>
  );
}

/** Every few days a date under the axis: one per ~90 px, whatever the length. */
function xLabels(dates: string[], xOf: (i: number) => number, W: number) {
  const every = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(W / 90))));
  return dates.map((d, i) => ({ i, d })).filter(({ i }) => i % every === 0 || i === dates.length - 1).map(({ i, d }) => ({ x: xOf(i), text: day(d) }));
}

function Tip({ W, at, children }: { W: number; at: number | null; children: React.ReactNode }) {
  if (at === null) return null;
  const left = `${Math.min(Math.max((at / W) * 100, 12), 88)}%`;
  return (
    <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-action px-3 py-2 text-sm font-semibold whitespace-nowrap text-paper shadow-lg" style={{ left }}>
      {children}
    </div>
  );
}

function A11yTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** One count per day as columns, the last (today, maybe not over) lighter. */
export function Columns({ data, label, partialLast = false }: { data: Point[]; label: string; partialLast?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, W, IW } = useWidth();
  const yTicks = useMemo(() => ticks(Math.max(...data.map((d) => d.value), 1)), [data]);
  const top = yTicks[yTicks.length - 1];
  const band = IW / data.length;
  const bw = Math.min(24, band * 0.62);
  const xOf = (i: number) => PAD.left + band * i + band / 2;
  const h = (v: number) => (v / top) * IH;
  return (
    <div ref={ref} className="relative">
      <Frame W={W} yTicks={yTicks} top={top} labels={xLabels(data.map((d) => d.date), xOf, W)} onLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const x = xOf(i) - bw / 2;
          const bh = h(d.value);
          const r = Math.min(4, bh);
          const y0 = PAD.top + IH;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={PAD.left + band * i} y={PAD.top} width={band} height={IH} fill="transparent" />
              {bh > 0 && (
                <path
                  d={`M${x},${y0} V${y0 - bh + r} Q${x},${y0 - bh} ${x + r},${y0 - bh} H${x + bw - r} Q${x + bw},${y0 - bh} ${x + bw},${y0 - bh + r} V${y0} Z`}
                  fill={SERIES.main}
                  opacity={hover === null || hover === i ? (partialLast && i === data.length - 1 ? 0.45 : 1) : 0.35}
                />
              )}
            </g>
          );
        })}
      </Frame>
      <Tip W={W} at={hover === null ? null : xOf(hover)}>{hover !== null && `${day(data[hover].date)}: ${n(data[hover].value)} ${label}`}</Tip>
      <A11yTable caption={label} head={["Day", label]} rows={data.map((d) => [day(d.date), d.value])} />
    </div>
  );
}

/** A level over time: a 2 px line with a light wash under it, and a dot on the last day. */
export function Line({ data, label }: { data: Point[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, W, IW } = useWidth();
  const gid = useId();
  const yTicks = useMemo(() => ticks(Math.max(...data.map((d) => d.value), 1)), [data]);
  const top = yTicks[yTicks.length - 1];
  const step = data.length > 1 ? IW / (data.length - 1) : IW;
  const xOf = (i: number) => PAD.left + step * i;
  const yOf = (v: number) => PAD.top + IH - (v / top) * IH;
  const path = data.map((d, i) => `${i ? "L" : "M"}${xOf(i)},${yOf(d.value)}`).join(" ");
  const last = data.length - 1;
  return (
    <div ref={ref} className="relative">
      <Frame W={W} yTicks={yTicks} top={top} labels={xLabels(data.map((d) => d.date), xOf, W)} onLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={SERIES.main} stopOpacity={0.14} />
            <stop offset="1" stopColor={SERIES.main} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <path d={`${path} L${xOf(last)},${PAD.top + IH} L${xOf(0)},${PAD.top + IH} Z`} fill={`url(#${gid})`} />
        <path d={path} fill="none" stroke={SERIES.main} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <line x1={xOf(hover)} x2={xOf(hover)} y1={PAD.top} y2={PAD.top + IH} stroke={AXIS_TEXT} strokeWidth={1} />}
        {[hover ?? last].map((i) => (
          <circle key={i} cx={xOf(i)} cy={yOf(data[i].value)} r={5} fill={SERIES.main} stroke="#fff" strokeWidth={2} />
        ))}
        {data.map((d, i) => (
          <rect key={d.date} x={xOf(i) - step / 2} y={PAD.top} width={step} height={IH} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
        ))}
      </Frame>
      <Tip W={W} at={hover === null ? null : xOf(hover)}>{hover !== null && `${day(data[hover].date)}: ${n(data[hover].value)} ${label}`}</Tip>
      <A11yTable caption={label} head={["Day", label]} rows={data.map((d) => [day(d.date), d.value])} />
    </div>
  );
}

/** Two counts per day side by side (a: terracotta, b: yellow), with a legend. */
export function PairedColumns({ data, a, b }: { data: Pair[]; a: string; b: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, W, IW } = useWidth();
  const yTicks = useMemo(() => ticks(Math.max(...data.flatMap((d) => [d.a, d.b]), 1)), [data]);
  const top = yTicks[yTicks.length - 1];
  const band = IW / data.length;
  const bw = Math.min(12, (band * 0.7) / 2);
  const xOf = (i: number) => PAD.left + band * i + band / 2;
  const y0 = PAD.top + IH;
  const bar = (x: number, v: number, fill: string, dim: boolean) => {
    const bh = (v / top) * IH;
    if (bh <= 0) return null;
    const r = Math.min(3, bh);
    return <path d={`M${x},${y0} V${y0 - bh + r} Q${x},${y0 - bh} ${x + r},${y0 - bh} H${x + bw - r} Q${x + bw},${y0 - bh} ${x + bw},${y0 - bh + r} V${y0} Z`} fill={fill} opacity={dim ? 0.35 : 1} />;
  };
  const totalA = data.reduce((s, d) => s + d.a, 0);
  const totalB = data.reduce((s, d) => s + d.b, 0);
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-base text-ink">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: SERIES.main }} />{a} <b>{n(totalA)}</b></span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: SERIES.second }} />{b} <b>{n(totalB)}</b></span>
      </div>
      <div ref={ref} className="relative">
        <Frame W={W} yTicks={yTicks} top={top} labels={xLabels(data.map((d) => d.date), xOf, W)} onLeave={() => setHover(null)}>
          {data.map((d, i) => {
            const dim = hover !== null && hover !== i;
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                <rect x={PAD.left + band * i} y={PAD.top} width={band} height={IH} fill="transparent" />
                {bar(xOf(i) - bw - 1, d.a, SERIES.main, dim)}
                {bar(xOf(i) + 1, d.b, SERIES.second, dim)}
              </g>
            );
          })}
        </Frame>
        <Tip W={W} at={hover === null ? null : xOf(hover)}>{hover !== null && `${day(data[hover].date)}: ${n(data[hover].a)} ${a.toLowerCase()}, ${n(data[hover].b)} ${b.toLowerCase()}`}</Tip>
        <A11yTable caption={`${a} and ${b}`} head={["Day", a, b]} rows={data.map((d) => [day(d.date), d.a, d.b])} />
      </div>
    </div>
  );
}

/** A 12-to-30-point trend line for a number tile. */
export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const w = 120;
  const h = 32;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${i * step},${h - 3 - (v / max) * (h - 6)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-28" aria-hidden>
      <polyline points={pts} fill="none" stroke="#c9b7a8" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={(values.length - 1) * step} cy={h - 3 - (values[values.length - 1] / max) * (h - 6)} r={3.5} fill={SERIES.main} />
    </svg>
  );
}
