"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, number, type Summary } from "@/lib/sales";

function dayLabel(value: string) {
  return new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(value));
}

export function Trend({ data }: { data: Summary["trend"] }) {
  return <div className="chart" aria-label="Gráfico de valor comercial a través del tiempo">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ left: 4, right: 14, top: 10, bottom: 6 }}>
        <defs><linearGradient id="sales-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#F0E300" stopOpacity={0.27} />
          <stop offset="100%" stopColor="#F0E300" stopOpacity={0.015} />
        </linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#454542" strokeDasharray="4 4" />
        <XAxis dataKey="date" tickFormatter={dayLabel} minTickGap={32} tick={{ fill: "#bdbdb7", fontSize: 11 }} tickLine={false} axisLine={false} tickMargin={9} />
        <YAxis width={55} allowDecimals={false} tick={{ fill: "#bdbdb7", fontSize: 11 }} tickLine={false} axisLine={false}
          tickFormatter={(value: number) => value === 0 ? "$0" : value >= 1e6 ? "$" + number(Math.round(value / 100000) / 10) + " M" : "$" + number(Math.round(value / 1000)) + " mil"} />
        <Tooltip labelFormatter={(label) => dayLabel(String(label))} formatter={(value) => [money(Number(value)), "Valor comercial"]}
          contentStyle={{ background: "#141414", border: "1px solid #42423c", borderRadius: 10, color: "white" }}
          labelStyle={{ color: "#ddd" }} itemStyle={{ color: "#f0e300" }} />
        <Area type="monotone" dataKey="revenue" stroke="#F0E300" strokeWidth={2.5} fill="url(#sales-fill)" activeDot={{ r: 5 }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}
