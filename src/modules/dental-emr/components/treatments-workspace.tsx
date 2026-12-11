"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ClipboardList,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";
import type {
  EmrBranchOption,
  EmrDoctorOption,
  EmrPatientOption,
} from "./dental-emr-workspace";

export interface TreatmentPlanRecord {
  id: string;
  title: string;
  status: string;
  estimatedTotal: number;
  notes: string | null;
  createdAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string } | null;
  doctor: { id: string; firstName: string; lastName: string } | null;
  branch: { id: string; code: string; name: string } | null;
  items: {
    id: string;
    procedureName: string;
    toothNumber: string | null;
    surface: string | null;
    estimatedFee: number;
    discount: number;
    status: string;
    completedAt: string | Date | null;
    notes: string | null;
  }[];
}

interface TreatmentsWorkspaceProps {
  patients: EmrPatientOption[];
  doctors: EmrDoctorOption[];
  branches: EmrBranchOption[];
  defaultBranchId: string;
  initialPlans: TreatmentPlanRecord[];
  canCreate: boolean;
  canEdit: boolean;
}

export function TreatmentsWorkspace({
  patients,
  doctors,
  branches,
  defaultBranchId,
  initialPlans,
  canCreate,
  canEdit,
}: TreatmentsWorkspaceProps) {
  const router = useRouter();
  const [plans, setPlans] = React.useState(initialPlans);
  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [doctorId, setDoctorId] = React.useState(doctors[0]?.id ?? "");
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [title, setTitle] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [items, setItems] = React.useState([
    { procedureName: "", toothNumber: "", estimatedFee: 15000, discount: 0 },
  ]);
  const [saving, setSaving] = React.useState(false);

  const estimatedTotal = items.reduce(
    (sum, it) => sum + Math.max(0, Number(it.estimatedFee || 0) - Number(it.discount || 0)),
    0
  );

  function addItem() {
    setItems((prev) => [
      ...prev,
      { procedureName: "", toothNumber: "", estimatedFee: 5000, discount: 0 },
    ]);
  }

  function removeItem(idx: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !doctorId || !branchId) {
      toast.error("Select patient, doctor, and branch.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/treatments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          doctorId,
          branchId,
          title,
          notes: notes || null,
          items: items.map((it) => ({
            procedureName: it.procedureName,
            toothNumber: it.toothNumber || null,
            estimatedFee: Number(it.estimatedFee || 0),
            discount: Number(it.discount || 0),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to create treatment plan");
      }

      toast.success(`Treatment plan created (PKR ${Number(data.estimatedTotal).toLocaleString()})`);
      setTitle("");
      setNotes("");
      setItems([{ procedureName: "", toothNumber: "", estimatedFee: 15000, discount: 0 }]);

      const refreshed = await fetch("/api/treatments");
      if (refreshed.ok) {
        const json = await refreshed.json();
        setPlans(json.items ?? []);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create plan");
    } finally {
      setSaving(false);
    }
  }

  async function handleItemStatus(
    itemId: string,
    status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
  ) {
    try {
      const res = await fetch(`/api/treatments/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to update procedure");
      }
      toast.success(`Procedure marked ${status.replace("_", " ").toLowerCase()}`);

      const refreshed = await fetch("/api/treatments");
      if (refreshed.ok) {
        const json = await refreshed.json();
        setPlans(json.items ?? []);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Treatment Plans"
        description="Build multi-procedure dental treatment plans with PKR estimates and staged clinical completion."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {canCreate && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Create Treatment Plan</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreatePlan} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Patient</Label>
                  <Select value={patientId} onValueChange={setPatientId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select patient" />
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

                <div className="space-y-1.5">
                  <Label htmlFor="planTitle">Plan Title</Label>
                  <Input
                    id="planTitle"
                    required
                    placeholder="e.g., Endodontic & Crown Restoration #46"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Procedures</Label>
                    <Button type="button" variant="outline" size="sm" onClick={addItem}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Procedure
                    </Button>
                  </div>

                  {items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#57534A]">
                          Step #{idx + 1}
                        </span>
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-700"
                            onClick={() => removeItem(idx)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      <Input
                        required
                        placeholder="Procedure (e.g., Root Canal Therapy)"
                        value={item.procedureName}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx].procedureName = e.target.value;
                          setItems(next);
                        }}
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <Input
                          placeholder="Tooth #"
                          value={item.toothNumber}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].toothNumber = e.target.value;
                            setItems(next);
                          }}
                        />
                        <Input
                          type="number"
                          min={0}
                          placeholder="Fee (PKR)"
                          value={item.estimatedFee}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].estimatedFee = Number(e.target.value);
                            setItems(next);
                          }}
                        />
                        <Input
                          type="number"
                          min={0}
                          placeholder="Discount"
                          value={item.discount}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].discount = Number(e.target.value);
                            setItems(next);
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-md border border-border bg-[#FAF5EB] px-3 py-2 text-sm">
                  <span className="font-medium text-[#57534A]">Estimated Total</span>
                  <span className="font-heading text-base font-medium tabular-nums text-[#111110]">
                    PKR {estimatedTotal.toLocaleString()}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="planNotes">Clinical Notes</Label>
                  <Textarea
                    id="planNotes"
                    rows={2}
                    placeholder="Staging sequence or consent notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <Button type="submit" className="w-full" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Plan...
                    </>
                  ) : (
                    "Create Treatment Plan"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className={canCreate ? "lg:col-span-7" : "lg:col-span-12"}>
          <CardHeader>
            <CardTitle>Active & Proposed Plans ({plans.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {plans.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No treatment plans yet"
                description="Create a structured treatment plan with PKR estimates to track procedures."
              />
            ) : (
              <div className="space-y-4">
                {plans.map((plan) => (
                  <div
                    key={plan.id}
                    className="rounded-md border border-border bg-[#FAF8F4]/70 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-sm text-[#111110]">
                          {plan.title}
                        </div>
                        <div className="text-xs text-[#57534A]">
                          {plan.patient
                            ? `${plan.patient.patientCode} · ${plan.patient.firstName} ${plan.patient.lastName}`
                            : "Patient"}
                          {plan.doctor ? ` · Dr. ${plan.doctor.firstName} ${plan.doctor.lastName}` : ""}
                          {plan.branch ? ` · ${plan.branch.code}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            plan.status === "COMPLETED"
                              ? "success"
                              : plan.status === "IN_PROGRESS"
                                ? "info"
                                : "outline"
                          }
                        >
                          {plan.status}
                        </Badge>
                        <span className="font-heading text-sm font-medium tabular-nums text-[#111110]">
                          PKR {plan.estimatedTotal.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-border/70 pt-2.5">
                      {plan.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/60 bg-white px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-[#111110]">
                              {it.procedureName}
                            </span>
                            {it.toothNumber && (
                              <span className="ml-1.5 font-mono text-[#9B7C44]">
                                #{it.toothNumber}
                              </span>
                            )}
                            <span className="ml-2 tabular-nums text-[#57534A]">
                              PKR {(it.estimatedFee - it.discount).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={
                                it.status === "COMPLETED"
                                  ? "success"
                                  : it.status === "IN_PROGRESS"
                                    ? "info"
                                    : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {it.status}
                            </Badge>
                            {canEdit && it.status !== "COMPLETED" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 px-2 text-[11px]"
                                onClick={() =>
                                  handleItemStatus(
                                    it.id,
                                    it.status === "PLANNED" ? "IN_PROGRESS" : "COMPLETED"
                                  )
                                }
                              >
                                <CheckCircle2 className="h-3 w-3 mr-1" />
                                {it.status === "PLANNED" ? "Start" : "Complete"}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="text-[11px] tabular-nums text-[#57534A]">
                      Created {formatDateTime(plan.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
