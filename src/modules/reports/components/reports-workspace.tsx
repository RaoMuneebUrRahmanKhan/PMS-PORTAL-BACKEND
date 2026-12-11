"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  UserRound,
  CalendarCheck2,
  Banknote,
  Receipt,
  Download,
  Printer,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ReportsOverview } from "../service";

interface ReportsWorkspaceProps {
  data: ReportsOverview;
  canExport: boolean;
}

export function ReportsWorkspace({ data, canExport }: ReportsWorkspaceProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Branch-wise and consolidated performance across patients, appointments, clinical utilization, and financial collections."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print Summary
            </Button>
            {canExport && (
              <Button asChild size="sm">
                <a href="/api/reports/export">
                  <Download className="h-4 w-4" />
                  Export CSV
                </a>
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Registered Patients"
          value={data.totalPatients}
          subtitle="Organization-wide patient registry"
          icon={UserRound}
        />
        <StatCard
          title="Appointment Completion"
          value={`${data.completionRatePct}%`}
          subtitle={`${data.completedAppointments} of ${data.totalAppointments} · ${data.noShowAppointments} no-shows`}
          icon={CalendarCheck2}
        />
        <StatCard
          title="Collected Revenue"
          value={`PKR ${data.totalCollected.toLocaleString()}`}
          subtitle={`Billed: PKR ${data.totalBilled.toLocaleString()}`}
          icon={Banknote}
        />
        <StatCard
          title="Outstanding Receivables"
          value={`PKR ${data.totalOutstanding.toLocaleString()}`}
          subtitle={`${data.openLabOrders} open lab cases · ${data.lowStockCount} low-stock batches`}
          icon={Receipt}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Branch Revenue & Collections (PKR)</CardTitle>
          </CardHeader>
          <CardContent>
            {data.branchBreakdown.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-[#57534A]">
                No branch revenue data available yet.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.branchBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" vertical={false} />
                    <XAxis dataKey="branchCode" tick={{ fontSize: 12, fill: "#111110" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#57534A" }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "6px",
                        borderColor: "#E5DFD3",
                        backgroundColor: "#FFFFFF",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="billed" name="Billed (PKR)" fill="#141413" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collected" name="Collected (PKR)" fill="#9B7C44" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Doctor Utilization</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Doctor</TableHead>
                  <TableHead className="text-right">Appointments</TableHead>
                  <TableHead className="text-right">Completed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.doctorBreakdown.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-xs text-[#57534A] py-8">
                      No doctor appointment records yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.doctorBreakdown.map((d) => (
                    <TableRow key={d.doctorName}>
                      <TableCell>
                        <div className="text-xs font-medium text-[#111110]">
                          {d.doctorName}
                        </div>
                        <div className="text-[11px] text-[#57534A]">
                          {d.specialization}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {d.appointments}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {d.completed}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
