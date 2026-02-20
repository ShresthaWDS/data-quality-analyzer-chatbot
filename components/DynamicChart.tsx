"use client";
import { useMemo, useState } from 'react';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d'];
const BAR_COLORS = ['#22d3ee', '#38bdf8', '#60a5fa', '#818cf8', '#2dd4bf', '#06b6d4'];

type ChartDatum = Record<string, unknown>;
type ChartData = {
    type?: string;
    data?: ChartDatum[] | Record<string, unknown>;
    dataKey?: string;
    nameKey?: string;
};

export default function DynamicChart({ chartData }: { chartData?: ChartData | null }) {
    const [activeBarIndex, setActiveBarIndex] = useState<number | null>(null);
    const numberFormatter = useMemo(() => new Intl.NumberFormat('en-US'), []);
    if (!chartData) return null;

    const { type, data, dataKey, nameKey } = chartData;

    const rawType = String(type || '').toLowerCase();
    const normalizedType = rawType.includes('pie')
        ? 'pie'
        : rawType.includes('line')
            ? 'line'
            : rawType.includes('bar')
                ? 'bar'
                : '';

    const normalizedData = Array.isArray(data)
        ? data
        : data && typeof data === 'object'
            ? Object.entries(data).map(([name, value]) => ({ name, value }))
            : [];

    if (!normalizedType || normalizedData.length === 0) return null;

    const firstRow = normalizedData[0] as Record<string, unknown>;
    const rowKeys = Object.keys(firstRow || {});
    if (rowKeys.length === 0) return null;

    const isNumericLike = (value: unknown) => {
        if (typeof value === 'number') return Number.isFinite(value);
        if (typeof value === 'string' && value.trim() !== '') return Number.isFinite(Number(value));
        return false;
    };

    const inferredNameKey = (typeof nameKey === 'string' && rowKeys.includes(nameKey))
        ? nameKey
        : rowKeys.find((key) => /name|label|category|year|date/i.test(key)) || rowKeys[0];

    const inferredDataKey = (typeof dataKey === 'string' && rowKeys.includes(dataKey))
        ? dataKey
        : rowKeys.find((key) => /count|total|value|amount|num/i.test(key))
            || rowKeys.find((key) => key !== inferredNameKey && isNumericLike(firstRow[key]));

    const resolvedDataKey = inferredDataKey || '__value';
    const preparedData = normalizedData.map((row: Record<string, unknown>) => ({
        ...row,
        [resolvedDataKey]: inferredDataKey
            ? (isNumericLike(row[resolvedDataKey]) ? Number(row[resolvedDataKey]) : 0)
            : 1
    }));

    const formatNumber = (value: unknown) => {
        if (typeof value === 'number' && Number.isFinite(value)) {
            return numberFormatter.format(value);
        }
        if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
            return numberFormatter.format(Number(value));
        }
        return String(value ?? '');
    };

    const renderChart = () => {
        switch (normalizedType) {
            case 'bar':
                return (
                    <BarChart
                        data={preparedData}
                        margin={{ top: 16, right: 20, left: 10, bottom: 5 }}
                        onMouseMove={(state: { isTooltipActive?: boolean; activeTooltipIndex?: number }) => {
                            if (state.isTooltipActive && typeof state.activeTooltipIndex === 'number') {
                                setActiveBarIndex(state.activeTooltipIndex);
                            }
                        }}
                        onMouseLeave={() => setActiveBarIndex(null)}
                    >
                        <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#94a3b8" opacity={0.35} />
                        <XAxis dataKey={inferredNameKey} tick={{ fill: '#dbeafe', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis
                            tick={{ fill: '#dbeafe', fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(value: number) => formatNumber(value)}
                        />
                        <Tooltip
                            cursor={{ fill: 'rgba(14, 116, 144, 0.25)' }}
                            contentStyle={{
                                backgroundColor: '#0f172a',
                                border: '1px solid #334155',
                                borderRadius: '12px',
                                color: '#e2e8f0',
                            }}
                            labelStyle={{ color: '#f8fafc', fontWeight: 600 }}
                            itemStyle={{ color: '#e2e8f0' }}
                            formatter={(value: unknown) => formatNumber(value)}
                        />
                        <Legend wrapperStyle={{ color: '#dbeafe' }} />
                        <Bar dataKey={resolvedDataKey} radius={[10, 10, 4, 4]} barSize={48} animationDuration={800}>
                            {preparedData.map((row, index) => {
                                const isActive = activeBarIndex === index;
                                return (
                                    <Cell
                                        key={`bar-cell-${index}`}
                                        fill={BAR_COLORS[index % BAR_COLORS.length]}
                                        fillOpacity={isActive ? 1 : 0.78}
                                        stroke={isActive ? '#e2e8f0' : '#0f172a'}
                                        strokeWidth={isActive ? 2 : 1}
                                    />
                                );
                            })}
                        </Bar>
                    </BarChart>
                );
            case 'line':
                return (
                    <LineChart data={preparedData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey={inferredNameKey} />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Line type="monotone" dataKey={resolvedDataKey} stroke="#4f46e5" strokeWidth={2} />
                    </LineChart>
                );
            case 'pie':
                return (
                    <PieChart>
                        <Pie data={preparedData} cx="50%" cy="50%" labelLine={false}
                        // label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        label={({ name, value, percent }) => {
                    const safePercent = typeof percent === "number" ? (percent * 100).toFixed(1) : "0.0";
                    return `${String(name ?? '')}: ${Number(value ?? 0)} (${safePercent}%)`;
                  }}
                         outerRadius={80} fill="#8884d8" dataKey={resolvedDataKey} nameKey={inferredNameKey}>
                            {preparedData.map((entry: ChartDatum, index: number) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                        </Pie>
                        <Tooltip />
                    </PieChart>
                );
            default:
                return null;
        }
    };

    return (
        <div className="h-80 w-full mt-4 bg-gradient-to-br from-cyan-900 via-cyan-900 to-slate-900 p-4 rounded-lg shadow-sm border border-slate-200">
            <ResponsiveContainer width="100%" height="100%">
                {renderChart()}
            </ResponsiveContainer>
        </div>
    );
}
