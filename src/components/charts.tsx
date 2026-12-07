/** Server-rendered SVG charts. Every bar, column and slice is a link to its drill-down. */
import Link from "next/link";

export interface Datum { label: string; value: number; href: string; color?: string; display?: string }

export function BarList({ data, format, max }: { data: Datum[]; format: (n: number) => string; max?: number }) {
  const m = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-1.5">
      {data.map((d) => (
        <li key={d.label + d.href}>
          <Link href={d.href} className="group block no-underline" title={`${d.label}: ${d.display ?? format(d.value)} (open breakdown)`}>
            <div className="flex justify-between gap-2 text-[13px]"><span className="truncate text-slate-700 group-hover:text-brand">{d.label}</span><span className="num font-semibold text-slate-900">{d.display ?? format(d.value)}</span></div>
            <div className="mt-0.5 h-2.5 rounded bg-slate-100"><div className="h-full rounded group-hover:opacity-80" style={{ width: `${Math.max(0.5, (d.value / m) * 100)}%`, background: d.color ?? "var(--brand)" }} /></div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Grouped columns, e.g. released vs spent by quarter. */
export function Columns({ groups, series, format, height = 180 }: { groups: { label: string; values: { value: number; href: string }[] }[]; series: { name: string; color: string }[]; format: (n: number) => string; height?: number }) {
  const max = Math.max(1, ...groups.flatMap((g) => g.values.map((v) => v.value)));
  const W = 560, H = height, pad = 28, gw = (W - pad) / Math.max(1, groups.length), bw = Math.min(34, (gw - 16) / series.length);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full" role="img">
        {[0, 0.5, 1].map((t) => <g key={t}><line x1={pad} x2={W} y1={H - t * (H - 10)} y2={H - t * (H - 10)} stroke="#e2e8f0" /><text x={pad - 4} y={H - t * (H - 10) + 3} fontSize="9" textAnchor="end" fill="#94a3b8">{format(max * t)}</text></g>)}
        {groups.map((g, gi) => (
          <g key={g.label}>
            {g.values.map((v, si) => {
              const h = (v.value / max) * (H - 10);
              const x = pad + gi * gw + (gw - bw * series.length) / 2 + si * bw;
              return (
                <a key={si} href={v.href} className="bar-link">
                  <title>{`${g.label} ${series[si].name}: ${format(v.value)}`}</title>
                  <rect x={x + 1} y={H - h} width={bw - 2} height={Math.max(1, h)} rx="2" fill={series[si].color} />
                </a>
              );
            })}
            <text x={pad + gi * gw + gw / 2} y={H + 16} fontSize="11" textAnchor="middle" fill="#475569">{g.label}</text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-xs">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}</div>
    </div>
  );
}

export function Donut({ data, format, size = 150, center }: { data: Datum[]; format: (n: number) => string; size?: number; center?: { value: string; label: string; href: string } }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = 52, c = 2 * Math.PI * r;
  const offs = data.reduce<number[]>((acc, d, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + (data[i - 1].value / total) * c); return acc; }, []);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 140 140" width={size} height={size} role="img">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#f1f5f9" strokeWidth="22" />
        {data.map((d, i) => {
          const len = (d.value / total) * c, off = offs[i];
          return (
            <a key={d.label} href={d.href} className="bar-link"><title>{`${d.label}: ${format(d.value)}`}</title>
              <circle cx="70" cy="70" r={r} fill="none" stroke={d.color} strokeWidth="22" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />
            </a>
          );
        })}
        {center && <a href={center.href}><text x="70" y="70" textAnchor="middle" fontSize="20" fontWeight="700" fill="#0f172a">{center.value}</text><text x="70" y="86" textAnchor="middle" fontSize="9" fill="#64748b">{center.label}</text></a>}
      </svg>
      <ul className="space-y-1 text-sm">
        {data.map((d) => <li key={d.label}><Link href={d.href} className="drill inline-flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />{d.label}: <b className="num">{format(d.value)}</b></Link></li>)}
      </ul>
    </div>
  );
}

/** Small line chart of values over periods (indicator actual vs target). */
export function Lines({ periods, series, format }: { periods: string[]; series: { name: string; color: string; values: (number | null)[]; hrefs?: (string | null)[]; dashed?: boolean }[]; format: (n: number) => string }) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const max = Math.max(1, ...all) * 1.1, min = Math.min(0, ...all);
  const W = 520, H = 170, pad = 34;
  const x = (i: number) => pad + (periods.length <= 1 ? (W - pad) / 2 : (i * (W - pad - 10)) / (periods.length - 1));
  const y = (v: number) => H - ((v - min) / (max - min)) * (H - 14);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full">
        {[0, 0.5, 1].map((t) => { const v = min + (max - min) * t; return <g key={t}><line x1={pad} x2={W} y1={y(v)} y2={y(v)} stroke="#e2e8f0" /><text x={pad - 4} y={y(v) + 3} fontSize="9" textAnchor="end" fill="#94a3b8">{format(v)}</text></g>; })}
        {periods.map((p, i) => <text key={p} x={x(i)} y={H + 16} fontSize="11" textAnchor="middle" fill="#475569">{p}</text>)}
        {series.map((s) => {
          const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)] as const)).filter(Boolean) as (readonly [number, number])[];
          return (
            <g key={s.name}>
              <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? "5 4" : undefined} />
              {s.values.map((v, i) => v == null ? null : (
                <a key={i} href={s.hrefs?.[i] ?? undefined}><title>{`${s.name} ${periods[i]}: ${format(v)}`}</title><circle cx={x(i)} cy={y(v)} r="5" fill="#fff" stroke={s.color} strokeWidth="2.5" /></a>
              ))}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex gap-4 text-xs">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: s.color }} />{s.name}</span>)}</div>
    </div>
  );
}
