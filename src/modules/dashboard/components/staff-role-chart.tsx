"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface StaffRoleChartProps {
  data: { role: string; count: number }[];
}

export function StaffRoleChart({ data }: StaffRoleChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        No staff role assignments found in this branch scope.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 12, fill: "#57534A" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="role"
            width={126}
            tick={{ fontSize: 12, fill: "#111110" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "#FAF5EB" }}
            contentStyle={{
              borderRadius: "6px",
              borderColor: "#E5DFD3",
              backgroundColor: "#FFFFFF",
              color: "#111110",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="count"
            name="Assigned Staff"
            fill="#9B7C44"
            radius={[0, 4, 4, 0]}
            barSize={18}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
