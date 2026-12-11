"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FlaskConical, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";

export interface LabOrderRecord {
  id: string;
  labOrderCode: string;
  labName: string;
  workType: string;
  toothNumbers: string | null;
  shade: string | null;
  material: string | null;
  status: string;
  cost: number;
  createdAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string } | null;
  doctor: { id: string; firstName: string; lastName: string } | null;
  branch: { id: string; code: string; name: string } | null;
}

const NEXT_STATUS: Record<string, { label: string; next: string } | undefined> = {
  ORDERED: { label: "Start Fabrication", next: "IN_PROGRESS" },
  IN_PROGRESS: { label: "Mark Trial Ready", next: "TRIAL_READY" },
  TRIAL_READY: { label: "Mark Received", next: "RECEIVED" },
  RECEIVED: { label: "Deliver to Patient", next: "DELIVERED_TO_PATIENT" },
};

interface LaboratoryWorkspaceProps {
  patients: { id: string; patientCode: string; firstName: string; lastName: string }[];
  doctors: { id: string; firstName: string; lastName: string }[];
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  initialOrders: LabOrderRecord[];
  canCreate: boolean;
  canEdit: boolean;
}

export function LaboratoryWorkspace({
  patients,
  doctors,
  branches,
  defaultBranchId,
  initialOrders,
  canCreate,
  canEdit,
}: LaboratoryWorkspaceProps) {
  const router = useRouter();
  const [orders, setOrders] = React.useState(initialOrders);
  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [doctorId, setDoctorId] = React.useState(doctors[0]?.id ?? "");
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [labName, setLabName] = React.useState("");
  const [workType, setWorkType] = React.useState("");
  const [toothNumbers, setToothNumbers] = React.useState("");
  const [shade, setShade] = React.useState("");
  const [material, setMaterial] = React.useState("");
  const [cost, setCost] = React.useState(8000);
  const [saving, setSaving] = React.useState(false);

  async function refresh() {
    const res = await fetch("/api/laboratory");
    if (res.ok) {
      const json = await res.json();
      setOrders(json.items ?? []);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !doctorId || !branchId) {
      toast.error("Select patient, doctor, and branch.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/laboratory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          doctorId,
          branchId,
          labName,
          workType,
          toothNumbers: toothNumbers || null,
          shade: shade || null,
          material: material || null,
          cost: Number(cost || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to create lab order");

      toast.success(`Created lab order ${data.labOrderCode}`);
      setLabName("");
      setWorkType("");
      setToothNumbers("");
      setShade("");
      setMaterial("");
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create lab order");
    } finally {
      setSaving(false);
    }
  }

  async function advanceStatus(id: string, nextStatus: string) {
    try {
      const res = await fetch(`/api/laboratory/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Update failed");
      toast.success(`Lab order updated to ${nextStatus.replace(/_/g, " ")}`);
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dental Laboratory"
        description="Track internal and external dental lab fabrication cases, shades, materials, and delivery status."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {canCreate && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>New Lab Order</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Patient</Label>
                  <Select value={patientId} onValueChange={setPatientId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Patient" />
                    </SelectTrigger>
                    <SelectContent>
                      {patients.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.patientCode} · {p.firstName} {p.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Doctor</Label>
                    <Select value={doctorId} onValueChange={setDoctorId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Doctor" />
                      </SelectTrigger>
                      <SelectContent>
                        {doctors.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            Dr. {d.firstName} {d.lastName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Branch</Label>
                    <Select value={branchId} onValueChange={setBranchId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Branch" />
                      </SelectTrigger>
                      <SelectContent>
                        {branches.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="labName">Lab / Vendor</Label>
                    <Input
                      id="labName"
                      required
                      placeholder="e.g., DaVinci In-House Lab"
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="workType">Work Type</Label>
                    <Input
                      id="workType"
                      required
                      placeholder="e.g., Zirconia Crown"
                      value={workType}
                      onChange={(e) => setWorkType(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Input
                    placeholder="Teeth (#16)"
                    value={toothNumbers}
                    onChange={(e) => setToothNumbers(e.target.value)}
                  />
                  <Input
                    placeholder="Shade (A2)"
                    value={shade}
                    onChange={(e) => setShade(e.target.value)}
                  />
                  <Input
                    type="number"
                    min={0}
                    placeholder="Cost (PKR)"
                    value={cost}
                    onChange={(e) => setCost(Number(e.target.value))}
                  />
                </div>

                <Input
                  placeholder="Material (e.g., Monolithic Zirconia)"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                />

                <Button type="submit" className="w-full" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Submit Lab Order"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className={canCreate ? "lg:col-span-7" : "lg:col-span-12"}>
          <CardHeader>
            <CardTitle>Lab Cases ({orders.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <EmptyState
                icon={FlaskConical}
                title="No lab orders yet"
                description="Crowns, bridges, dentures, and aligner cases will appear here."
              />
            ) : (
              <div className="space-y-3">
                {orders.map((o) => {
                  const nextAction = NEXT_STATUS[o.status];
                  return (
                    <div
                      key={o.id}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="info" className="font-mono tabular-nums">
                            {o.labOrderCode}
                          </Badge>
                          <Badge
                            variant={
                              o.status === "DELIVERED_TO_PATIENT"
                                ? "success"
                                : "outline"
                            }
                          >
                            {o.status.replace(/_/g, " ")}
                          </Badge>
                          {o.branch && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {o.branch.code}
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs tabular-nums text-[#57534A]">
                          {formatDateTime(o.createdAt)}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-[#111110]">
                        {o.workType} · {o.labName}
                        {o.toothNumbers ? ` (Teeth: ${o.toothNumbers})` : ""}
                        {o.shade ? ` · Shade ${o.shade}` : ""}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534A]">
                        <span>
                          {o.patient
                            ? `${o.patient.patientCode} · ${o.patient.firstName} ${o.patient.lastName}`
                            : "Patient"}
                          {o.doctor ? ` · Dr. ${o.doctor.firstName} ${o.doctor.lastName}` : ""}
                          {o.cost > 0 ? ` · PKR ${o.cost.toLocaleString()}` : ""}
                        </span>
                        {canEdit && nextAction && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => advanceStatus(o.id, nextAction.next)}
                          >
                            {nextAction.label}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
