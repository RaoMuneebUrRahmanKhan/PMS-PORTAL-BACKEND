import Link from "next/link";
import {
  Building2,
  Users,
  ArrowUpRight,
  Globe,
  UserRound,
  Stethoscope,
  CalendarDays,
  FileHeart,
  Grid3x3,
  Receipt,
} from "lucide-react";
import { requireAuth, hasPermission } from "@/lib/permissions";
import { getDashboardOverview } from "@/modules/dashboard/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = {
  title: "Dashboard",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireAuth();
  const data = await getDashboardOverview(ctx);

  const canManageBranches = hasPermission(ctx, "branches:view");
  const canManageStaff = hasPermission(ctx, "users:view");

  const scopeBadge = data.scope.activeBranch ? (
    <Badge variant="info" className="gap-1.5">
      <Building2 className="h-3 w-3" />
      {data.scope.activeBranch.name} ({data.scope.activeBranch.code})
    </Badge>
  ) : (
    <Badge variant="info" className="gap-1.5">
      <Globe className="h-3 w-3" />
      Consolidated · All Branches
    </Badge>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${ctx.firstName}`}
        description="Daily clinical overview for your active branch."
        badge={scopeBadge}
        actions={
          <div className="flex items-center gap-2">
            {canManageBranches && (
              <Button asChild variant="outline" size="sm">
                <Link href="/branches">
                  <Building2 className="h-4 w-4" />
                  Branches
                </Link>
              </Button>
            )}
            {canManageStaff && (
              <Button asChild size="sm">
                <Link href="/staff">
                  <Users className="h-4 w-4" />
                  Staff
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {/* Single Clean KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Patients"
          value={data.kpis.totalPatients}
          subtitle="Registered in clinic"
          icon={UserRound}
        />
        <StatCard
          title="Today's Appointments"
          value={data.kpis.todaysAppointments}
          subtitle="Scheduled today"
          icon={CalendarDays}
        />
        <StatCard
          title="Active Doctors"
          value={data.kpis.activeDoctors}
          subtitle="In current scope"
          icon={Stethoscope}
        />
        <StatCard
          title="Clinic Branches"
          value={data.kpis.activeBranches}
          subtitle={`${data.kpis.activeStaff} active staff`}
          icon={Building2}
        />
      </div>

      {/* Quick Access + Clinic Branches */}
      <div className="grid gap-6 lg:grid-cols-7">
        <Card className="lg:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Clinic Branches Overview</CardTitle>
              <CardDescription className="mt-1">
                Live operational clinics accessible under your account
              </CardDescription>
            </div>
            {canManageBranches && (
              <Button asChild variant="outline" size="sm">
                <Link href="/branches">All Branches</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {data.branches.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Building2}
                  title="No branches in current view"
                  description="Contact your Super Admin to assign clinic branches to your account."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Branch</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead>Assigned Staff</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.branches.map((branch) => (
                    <TableRow key={branch.id}>
                      <TableCell>
                        <div className="font-medium text-[#111110] flex items-center gap-2">
                          <span>{branch.name}</span>
                          {branch.isHeadquarters && (
                            <Badge variant="info" className="text-[10px]">
                              HQ
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#57534A]">
                          {branch.code}
                        </div>
                      </TableCell>
                      <TableCell className="text-[#57534A]">{branch.city}</TableCell>
                      <TableCell>
                        <span className="font-medium tabular-nums text-[#111110]">
                          {branch.staffCount}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={branch.isActive ? "success" : "secondary"}>
                          {branch.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {canManageBranches ? (
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/branches/${branch.id}`}>
                              Inspect
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Clinical Quick Access</CardTitle>
            <CardDescription>
              Direct navigation to core DaVinci clinic workflows
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
            {[
              {
                href: "/patients",
                label: "Patient Registry",
                detail: "Profiles, medical history & documents",
                icon: UserRound,
              },
              {
                href: "/appointments",
                label: "Appointment Calendar",
                detail: "Scheduling, check-ins & walk-ins",
                icon: CalendarDays,
              },
              {
                href: "/doctors",
                label: "Doctors & Schedules",
                detail: "Availability, leaves & branch fees",
                icon: Stethoscope,
              },
              {
                href: "/odontogram",
                label: "Dental Odontogram",
                detail: "FDI & Universal tooth charting",
                icon: Grid3x3,
              },
              {
                href: "/dental-records",
                label: "Clinical EMR",
                detail: "Consultations, diagnoses & Rx",
                icon: FileHeart,
              },
              {
                href: "/billing",
                label: "Billing & Invoices",
                detail: "Payments, receipts & balances",
                icon: Receipt,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-center justify-between gap-3 rounded-md border border-border bg-[#FAF8F4]/60 px-3 py-2.5 transition-colors hover:border-[#C9A96E] hover:bg-[#FAF5EB]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-white text-[#9B7C44]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#111110]">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-[#57534A] truncate">
                        {item.detail}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#57534A] group-hover:text-[#9B7C44]" />
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
