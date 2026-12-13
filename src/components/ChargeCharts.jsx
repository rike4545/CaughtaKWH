// Recharts-based charts for the charger detail view. Loaded lazily from main.jsx so the
// ~70 kB charting library is not part of the first paint of the dashboard.
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTooltip } from './ui.jsx';

export function ModelPriceChart({ rows, bestSlot, slotLabel, money, getBarColor }) {
  return <ResponsiveContainer width="100%" height={260}><BarChart data={rows} barCategoryGap="10%"><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="slotLabel" interval={5} tick={{ fill: 'var(--muted)', fontSize: 12 }}/><YAxis tickFormatter={money} tick={{ fill: 'var(--muted)', fontSize: 12 }} width={48}/><Tooltip content={<ChartTooltip formatter={money}/>}/>{bestSlot != null && <ReferenceLine x={slotLabel(bestSlot)} stroke="#53e0a3" strokeDasharray="4 3" label={{ value: 'Best', fill: '#53e0a3', fontSize: 11 }}/>}<Bar dataKey="expectedPrice" name="Expected $/kWh" radius={[4,4,0,0]}>{rows.map((row, i) => <Cell key={i} fill={getBarColor(row.expectedPrice)}/>)}</Bar></BarChart></ResponsiveContainer>;
}

export function OccupancyChart({ rows, q, slotLabel, barColor }) {
  return <ResponsiveContainer width="100%" height={220}><BarChart data={rows} barCategoryGap="10%"><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="slotLabel" interval={5} tick={{ fill: 'var(--muted)', fontSize: 12 }}/><YAxis tickFormatter={v => `${v}%`} domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 12 }} width={40}/><Tooltip content={<ChartTooltip formatter={v => `${v}% full`}/>}/>{q && <ReferenceLine x={slotLabel(q.slot)} stroke="#53e0a3" strokeDasharray="4 3" label={{ value: 'Open', fill: '#53e0a3', fontSize: 11 }}/>}<Bar dataKey="occupancy" name="Typical occupancy" radius={[4, 4, 0, 0]}>{rows.map((row, i) => <Cell key={i} fill={barColor(row.occupancy)}/>)}</Bar></BarChart></ResponsiveContainer>;
}

export function PriceHistoryChart({ rows, money }) {
  return <ResponsiveContainer width="100%" height={260}><LineChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="capturedLabel" hide/><YAxis tickFormatter={money} tick={{ fill: 'var(--muted)', fontSize: 12 }} width={48}/><Tooltip content={<ChartTooltip formatter={money}/>}/><Legend wrapperStyle={{ fontSize: 13, paddingTop: 8 }}/><Line type="monotone" dataKey="member" name="Tesla / member" dot={false} stroke="#53e0a3" strokeWidth={2}/><Line type="monotone" dataKey="nonMember" name="Non-Tesla" dot={false} stroke="#65a9ff" strokeWidth={2}/></LineChart></ResponsiveContainer>;
}
