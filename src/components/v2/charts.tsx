import Link from "next/link";

/** Smooth two-series area chart (released vs spent), each point links to its breakdown. */
export function AreaDuo({ data, fmt, hrefs }: { data: { q: string; released: number; spent: number }[]; fmt: (n: number) => string; hrefs: { released: string[]; spent: string[] } }) {
  const W = 640, H = 240, px = 28, top = 18, bottom = 34;
  const max = Math.max(1, ...data.flatMap((d) => [d.released, d.spent])) * 1.12;
  const x = (i: number) => px + (i * (W - px * 2)) / Math.max(1, data.length - 1);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const path = (k: "released" | "spent") => data.map((d, i) => {
    if (i === 0) return `M ${x(0)} ${y(d[k])}`;
    const x0 = x(i - 1), x1 = x(i), y0 = y(data[i - 1][k]), y1 = y(d[k]), c = (x1 - x0) / 2;
    return `C ${x0 + c} ${y0}, ${x1 - c} ${y1}, ${x1} ${y1}`;
  }).join(" ");
  const area = (k: "released" | "spent") => `${path(k)} L ${x(data.length - 1)} ${H - bottom} L ${x(0)} ${H - bottom} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Releases and spending by quarter">
      <defs>
        <linearGradient id="gR" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--brand)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--brand)" stopOpacity="0" /></linearGradient>
        <linearGradient id="gS" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1={px} x2={W - px} y1={y(max * t / 1.12)} y2={y(max * t / 1.12)} stroke="rgba(18,32,27,.07)" strokeDasharray="3 5" />)}
      <path d={area("released")} fill="url(#gR)" /><path d={area("spent")} fill="url(#gS)" />
      <path d={path("released")} fill="none" stroke="var(--brand)" strokeWidth="2.6" strokeLinecap="round" />
      <path d={path("spent")} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={d.q}>
          <Link href={hrefs.released[i]}><circle cx={x(i)} cy={y(d.released)} r="5" fill="#fff" stroke="var(--brand)" strokeWidth="2.5"><title>{`${d.q} released ${fmt(d.released)}`}</title></circle></Link>
          <Link href={hrefs.spent[i]}><circle cx={x(i)} cy={y(d.spent)} r="5" fill="#fff" stroke="var(--accent)" strokeWidth="2.5"><title>{`${d.q} spent ${fmt(d.spent)}`}</title></circle></Link>
          <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fill="#6b7671">{d.q}</text>
        </g>
      ))}
    </svg>
  );
}

/** Ring chart with rounded, gapped segments and a centred figure. */
export function Ring({ parts, center, sub, size = 168 }: { parts: { value: number; color: string; href: string; label: string }[]; center: string; sub: string; size?: number }) {
  const r = 62, c = 2 * Math.PI * r, total = parts.reduce((a, p) => a + p.value, 0) || 1, gap = 6;
  const offs = parts.reduce<number[]>((acc, p, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + (parts[i - 1].value / total) * c); return acc; }, []);
  return (
    <svg viewBox="0 0 160 160" width={size} height={size} role="img">
      <circle cx="80" cy="80" r={r} fill="none" stroke="#eef0ee" strokeWidth="14" />
      {parts.map((p, i) => { const len = Math.max(0, (p.value / total) * c - gap); return (
        <Link key={p.label} href={p.href}><circle cx="80" cy="80" r={r} fill="none" stroke={p.color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offs[i] - gap / 2} transform="rotate(-90 80 80)"><title>{`${p.label}: ${p.value}`}</title></circle></Link>
      ); })}
      <text x="80" y="80" textAnchor="middle" fontSize="30" fontWeight="600" fill="#12201b" style={{ fontFamily: '"Fraunces Variable", Georgia, serif' }}>{center}</text>
      <text x="80" y="100" textAnchor="middle" fontSize="11" fill="#6b7671">{sub}</text>
    </svg>
  );
}
