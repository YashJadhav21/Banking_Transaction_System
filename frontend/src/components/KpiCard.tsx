import type { ReactNode } from 'react';

interface Props {
  label: string;
  value: string;
  note?: ReactNode;
  /** Colour of the left edge: navy (default), green, or amber for items needing attention. */
  tone?: 'default' | 'success' | 'warning';
}

/** One headline figure (dashboard, profile pages). */
export function KpiCard({ label, value, note, tone = 'default' }: Props) {
  return (
    <div className={`kpi ${tone === 'default' ? '' : tone}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
