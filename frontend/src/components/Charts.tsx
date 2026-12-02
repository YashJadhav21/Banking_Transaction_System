import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { formatChannel, formatDate, formatMoney, formatNumber } from '../format';
import type { ChannelActivity, DayActivity } from '../types';

// One restrained palette for every chart: navy shades for volume, muted status colours for outcomes.
export const CHART_COLORS = {
  navy: '#1f4373',
  navyLight: '#9db4d3',
  success: '#3b8a52',
  rejected: '#d39a2e',
  failed: '#b94a4a',
  grid: '#e3e8ee',
  text: '#5d6b7b',
};

const axisStyle = { fontSize: 11, fill: CHART_COLORS.text };

/** Daily transaction counts as stacked bars: processed (navy) and not processed (light). */
export function DailyActivityChart({ data }: { data: DayActivity[] }) {
  const rows = data.map((d) => ({ ...d, label: formatDate(d.day).slice(0, 6) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }}
               interval="preserveStartEnd" minTickGap={18} />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip
          formatter={(value: number, name: string) => [formatNumber(value), name]}
          labelFormatter={(_, payload) => (payload?.[0] ? formatDate(payload[0].payload.day) : '')}
          contentStyle={{ fontSize: 12 }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" />
        <Bar dataKey="succeeded" name="Processed" stackId="day" fill={CHART_COLORS.navy} isAnimationActive={false} />
        <Bar dataKey="notSucceeded" name="Rejected / failed" stackId="day" fill={CHART_COLORS.navyLight} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Share of SUCCESS / REJECTED / FAILED as a ring, with the counts listed beside it. */
export function OutcomeChart({ succeeded, rejected, failed }: { succeeded: number; rejected: number; failed: number }) {
  const data = [
    { name: 'Success', value: succeeded, color: CHART_COLORS.success },
    { name: 'Rejected', value: rejected, color: CHART_COLORS.rejected },
    { name: 'Failed', value: failed, color: CHART_COLORS.failed },
  ];
  const total = succeeded + rejected + failed;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 150, height: 150, flexShrink: 0 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius={45} outerRadius={70} stroke="#ffffff" isAnimationActive={false}>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(value: number) => formatNumber(value)} contentStyle={{ fontSize: 12 }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <tbody>
          {data.map((d) => (
            <tr key={d.name}>
              <td style={{ padding: '5px 0' }}>
                <span style={{ display: 'inline-block', width: 10, height: 10, marginRight: 8, background: d.color }} />
                {d.name}
              </td>
              <td className="right">{formatNumber(d.value)}</td>
              <td className="right muted" style={{ width: 56 }}>
                {total ? `${formatNumber((d.value / total) * 100, 1)}%` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Transactions per channel as horizontal bars. */
export function ChannelChart({ data }: { data: ChannelActivity[] }) {
  const rows = data.map((d) => ({ ...d, label: formatChannel(d.channel) }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, rows.length * 42)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis type="number" tick={axisStyle} tickLine={false} axisLine={false} allowDecimals={false} />
        <YAxis type="category" dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} width={80} />
        <Tooltip
          formatter={(value: number, _name: string, item) => [
            `${formatNumber(value)} transactions · ${formatMoney(item.payload.amount)}`, 'Volume']}
          contentStyle={{ fontSize: 12 }}
        />
        <Bar dataKey="transactions" fill={CHART_COLORS.navy} barSize={18} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars for any label/value list (used by reports). */
export function SimpleBarChart({ data, valueLabel, format }: {
  data: { label: string; value: number }[];
  valueLabel: string;
  format: (value: number) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(140, data.length * 38)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis type="number" tick={axisStyle} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} width={140} />
        <Tooltip formatter={(value: number) => [format(value), valueLabel]} contentStyle={{ fontSize: 12 }} />
        <Bar dataKey="value" fill={CHART_COLORS.navy} barSize={16} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Amount per day, one bar segment per transaction type (rows already pivoted: one row per day). */
export function DailyAmountChart({ data }: {
  data: { day: string; DEPOSIT: number; WITHDRAWAL: number; TRANSFER: number }[];
}) {
  const rows = data.map((d) => ({ ...d, label: formatDate(d.day).slice(0, 6) }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 24 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }}
               interval="preserveStartEnd" minTickGap={18} />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false}
               tickFormatter={(v: number) => `${formatNumber(v / 1000)}k`} />
        <Tooltip formatter={(value: number, name: string) => [formatMoney(value), name]} contentStyle={{ fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" />
        <Bar dataKey="DEPOSIT" name="Deposit" stackId="day" fill={CHART_COLORS.navy} isAnimationActive={false} />
        <Bar dataKey="WITHDRAWAL" name="Withdrawal" stackId="day" fill={CHART_COLORS.navyLight} isAnimationActive={false} />
        <Bar dataKey="TRANSFER" name="Transfer" stackId="day" fill="#5f7fa8" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
