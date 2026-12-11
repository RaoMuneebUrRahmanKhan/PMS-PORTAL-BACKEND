import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { resolveScopedBranchIds, type AuthContext } from "@/lib/permissions-core";

export interface BranchRevenueRow {
  branchCode: string;
  branchName: string;
  billed: number;
  collected: number;
  outstanding: number;
  appointments: number;
}

export interface DoctorUtilizationRow {
  doctorName: string;
  specialization: string;
  appointments: number;
  completed: number;
}

export interface ReportsOverview {
  totalPatients: number;
  totalAppointments: number;
  completedAppointments: number;
  noShowAppointments: number;
  cancelledAppointments: number;
  completionRatePct: number;
  totalBilled: number;
  totalCollected: number;
  totalOutstanding: number;
  openLabOrders: number;
  lowStockCount: number;
  branchBreakdown: BranchRevenueRow[];
  doctorBreakdown: DoctorUtilizationRow[];
}

export async function getReportsAnalytics(
  ctx: AuthContext
): Promise<ReportsOverview> {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx);

  let branchQuery = supabase
    .from("branches")
    .select("id, code, name")
    .eq("organization_id", ctx.organizationId)
    .order("is_headquarters", { ascending: false });

  let aptQuery = supabase
    .from("appointments")
    .select("id, branch_id, doctor_id, status, doctor:doctors(first_name, last_name, specialization)")
    .eq("organization_id", ctx.organizationId);

  let invQuery = supabase
    .from("invoices")
    .select("id, branch_id, total, paid_amount, balance_due, status")
    .eq("organization_id", ctx.organizationId)
    .neq("status", "VOID");

  let labQuery = supabase
    .from("lab_orders")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.organizationId)
    .not("status", "in", "(DELIVERED_TO_PATIENT,CANCELLED)");

  let batchQuery = supabase
    .from("inventory_batches")
    .select("quantity, item:inventory_items(reorder_level)")
    .eq("organization_id", ctx.organizationId);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) {
      return {
        totalPatients: 0,
        totalAppointments: 0,
        completedAppointments: 0,
        noShowAppointments: 0,
        cancelledAppointments: 0,
        completionRatePct: 0,
        totalBilled: 0,
        totalCollected: 0,
        totalOutstanding: 0,
        openLabOrders: 0,
        lowStockCount: 0,
        branchBreakdown: [],
        doctorBreakdown: [],
      };
    }
    branchQuery = branchQuery.in("id", scopedBranchIds);
    aptQuery = aptQuery.in("branch_id", scopedBranchIds);
    invQuery = invQuery.in("branch_id", scopedBranchIds);
    labQuery = labQuery.in("branch_id", scopedBranchIds);
    batchQuery = batchQuery.in("branch_id", scopedBranchIds);
  }

  const [
    { count: totalPatients },
    { data: branches },
    { data: appointments },
    { data: invoices },
    { count: openLabOrders },
    { data: batches },
  ] = await Promise.all([
    supabase
      .from("patients")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId),
    branchQuery,
    aptQuery,
    invQuery,
    labQuery,
    batchQuery,
  ]);

  const aptList = appointments ?? [];
  const invList = invoices ?? [];
  const totalAppointments = aptList.length;
  const completedAppointments = aptList.filter((a) => a.status === "COMPLETED").length;
  const noShowAppointments = aptList.filter((a) => a.status === "NO_SHOW").length;
  const cancelledAppointments = aptList.filter((a) => a.status === "CANCELLED").length;
  const completionRatePct =
    totalAppointments > 0
      ? Math.round((completedAppointments / totalAppointments) * 100)
      : 0;

  const totalBilled = invList.reduce((s, i) => s + Number(i.total || 0), 0);
  const totalCollected = invList.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const totalOutstanding = invList.reduce((s, i) => s + Number(i.balance_due || 0), 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lowStockCount = (batches ?? []).filter((b: any) => {
    const reorder = b.item?.reorder_level ?? 10;
    return Number(b.quantity) <= Number(reorder);
  }).length;

  const branchBreakdown: BranchRevenueRow[] = (branches ?? []).map((b) => {
    const bInvs = invList.filter((i) => i.branch_id === b.id);
    const bApts = aptList.filter((a) => a.branch_id === b.id);
    return {
      branchCode: b.code,
      branchName: b.name,
      billed: bInvs.reduce((s, i) => s + Number(i.total || 0), 0),
      collected: bInvs.reduce((s, i) => s + Number(i.paid_amount || 0), 0),
      outstanding: bInvs.reduce((s, i) => s + Number(i.balance_due || 0), 0),
      appointments: bApts.length,
    };
  });

  const doctorMap = new Map<string, DoctorUtilizationRow>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const a of aptList as any[]) {
    if (!a.doctor) continue;
    const key = a.doctor_id as string;
    const prev = doctorMap.get(key) ?? {
      doctorName: `Dr. ${a.doctor.first_name} ${a.doctor.last_name}`,
      specialization: a.doctor.specialization ?? "Dentistry",
      appointments: 0,
      completed: 0,
    };
    prev.appointments += 1;
    if (a.status === "COMPLETED") prev.completed += 1;
    doctorMap.set(key, prev);
  }

  const doctorBreakdown = Array.from(doctorMap.values()).sort(
    (a, b) => b.appointments - a.appointments
  );

  return {
    totalPatients: totalPatients ?? 0,
    totalAppointments,
    completedAppointments,
    noShowAppointments,
    cancelledAppointments,
    completionRatePct,
    totalBilled,
    totalCollected,
    totalOutstanding,
    openLabOrders: openLabOrders ?? 0,
    lowStockCount,
    branchBreakdown,
    doctorBreakdown,
  };
}

export async function exportReportsCsv(ctx: AuthContext): Promise<string> {
  const data = await getReportsAnalytics(ctx);
  const header = [
    "Branch Code",
    "Branch Name",
    "Appointments",
    "Billed (PKR)",
    "Collected (PKR)",
    "Outstanding (PKR)",
  ];
  const rows = data.branchBreakdown.map((b) => [
    b.branchCode,
    `"${b.branchName.replace(/"/g, '""')}"`,
    String(b.appointments),
    String(b.billed),
    String(b.collected),
    String(b.outstanding),
  ]);
  return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
