"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pill, AlertTriangle, Loader2 } from "lucide-react";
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

export interface InventoryBatchRecord {
  id: string;
  branchId: string;
  itemId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string | Date | null;
  item: {
    id: string;
    sku: string;
    name: string;
    category: string;
    isMedication: boolean;
    unit: string;
    reorderLevel: number;
    sellingPrice: number;
  } | null;
  branch: { id: string; code: string; name: string } | null;
}

interface PharmacyWorkspaceProps {
  patients: { id: string; patientCode: string; firstName: string; lastName: string }[];
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  initialBatches: InventoryBatchRecord[];
  canDispense: boolean;
}

export function PharmacyWorkspace({
  patients,
  branches,
  defaultBranchId,
  initialBatches,
  canDispense,
}: PharmacyWorkspaceProps) {
  const router = useRouter();
  const [batches, setBatches] = React.useState(initialBatches);
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [batchId, setBatchId] = React.useState(initialBatches[0]?.id ?? "");
  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [quantity, setQuantity] = React.useState(1);
  const [dispensing, setDispensing] = React.useState(false);

  const branchBatches = batches.filter((b) => !branchId || b.branchId === branchId);

  async function refresh() {
    const res = await fetch("/api/pharmacy");
    if (res.ok) {
      const json = await res.json();
      setBatches(json.batches ?? []);
    }
  }

  async function handleDispense(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId || !batchId) {
      toast.error("Select branch and medication batch.");
      return;
    }
    setDispensing(true);
    try {
      const res = await fetch("/api/pharmacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          batchId,
          patientId: patientId || null,
          quantity: Number(quantity),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Dispensing failed");

      toast.success(`Dispensed ${quantity} unit(s). Remaining in batch: ${data.remainingQuantity}`);
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not dispense medication");
    } finally {
      setDispensing(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pharmacy"
        description="In-house medication dispensing with strict batch expiry enforcement and branch stock deduction."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {canDispense && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Dispense Medication</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDispense} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Branch</Label>
                  <Select value={branchId} onValueChange={setBranchId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Branch" />
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Patient (Optional)</Label>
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

                <div className="space-y-1.5">
                  <Label>Medication Batch</Label>
                  <Select value={batchId} onValueChange={setBatchId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select batch" />
                    </SelectTrigger>
                    <SelectContent>
                      {branchBatches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.item?.name ?? "Medication"} · Batch {b.batchNumber} (Qty: {b.quantity})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dispenseQty">Quantity</Label>
                  <Input
                    id="dispenseQty"
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={dispensing || branchBatches.length === 0}
                >
                  {dispensing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Dispensing...
                    </>
                  ) : (
                    "Dispense Medication"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className={canDispense ? "lg:col-span-7" : "lg:col-span-12"}>
          <CardHeader>
            <CardTitle>Medication Stock Batches ({batches.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {batches.length === 0 ? (
              <EmptyState
                icon={Pill}
                title="No medication batches stocked"
                description="Add medication items and stock batches in Inventory to begin dispensing."
              />
            ) : (
              <div className="space-y-3">
                {batches.map((b) => {
                  const isExpired =
                    b.expiryDate !== null &&
                    new Date(b.expiryDate).getTime() <= Date.now();
                  return (
                    <div
                      key={b.id}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-3.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#111110]">
                            {b.item?.name ?? "Medication"}
                          </span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {b.batchNumber}
                          </Badge>
                          {b.branch && (
                            <Badge variant="info" className="text-[10px]">
                              {b.branch.code}
                            </Badge>
                          )}
                          {isExpired && (
                            <Badge variant="destructive" className="text-[10px]">
                              <AlertTriangle className="h-3 w-3 mr-1" />
                              Expired
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs tabular-nums text-[#57534A]">
                          {b.expiryDate
                            ? `Expires: ${formatDateTime(b.expiryDate)}`
                            : "No expiry set"}
                          {b.item ? ` · PKR ${b.item.sellingPrice.toLocaleString()} / ${b.item.unit}` : ""}
                        </div>
                      </div>
                      <div className="font-heading text-base font-medium tabular-nums text-[#111110]">
                        {b.quantity} {b.item?.unit ?? "pcs"}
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
