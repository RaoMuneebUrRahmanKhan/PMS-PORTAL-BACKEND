"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Boxes, ArrowLeftRight, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { InventoryBatchRecord } from "./pharmacy-workspace";

export interface InventoryItemRecord {
  id: string;
  sku: string;
  name: string;
  category: string;
  isMedication: boolean;
  unit: string;
  reorderLevel: number;
  unitCost: number;
  sellingPrice: number;
}

interface InventoryWorkspaceProps {
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  initialItems: InventoryItemRecord[];
  initialBatches: InventoryBatchRecord[];
  canCreate: boolean;
  canManage: boolean;
}

export function InventoryWorkspace({
  branches,
  defaultBranchId,
  initialItems,
  initialBatches,
  canCreate,
  canManage,
}: InventoryWorkspaceProps) {
  const router = useRouter();
  const [items, setItems] = React.useState(initialItems);
  const [batches, setBatches] = React.useState(initialBatches);

  // New catalog item
  const [sku, setSku] = React.useState("");
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("Dental Consumables");
  const [isMedication, setIsMedication] = React.useState(false);
  const [unit, setUnit] = React.useState("box");
  const [sellingPrice, setSellingPrice] = React.useState(0);
  const [savingItem, setSavingItem] = React.useState(false);

  // Add batch
  const [batchBranchId, setBatchBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [batchItemId, setBatchItemId] = React.useState(initialItems[0]?.id ?? "");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [batchQty, setBatchQty] = React.useState(20);
  const [expiryDate, setExpiryDate] = React.useState("");
  const [savingBatch, setSavingBatch] = React.useState(false);

  // Transfer
  const [sourceBatchId, setSourceBatchId] = React.useState(initialBatches[0]?.id ?? "");
  const [targetBranchId, setTargetBranchId] = React.useState(branches[1]?.id ?? branches[0]?.id ?? "");
  const [transferQty, setTransferQty] = React.useState(5);
  const [transferring, setTransferring] = React.useState(false);

  async function refresh() {
    const res = await fetch("/api/inventory");
    if (res.ok) {
      const json = await res.json();
      setItems(json.items ?? []);
      setBatches(json.batches ?? []);
    }
  }

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    setSavingItem(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ITEM",
          sku,
          name,
          category,
          isMedication,
          unit,
          sellingPrice: Number(sellingPrice || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to create item");
      toast.success(`Added catalog item ${data.sku}`);
      setSku("");
      setName("");
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add item");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleAddBatch(e: React.FormEvent) {
    e.preventDefault();
    setSavingBatch(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_BATCH",
          branchId: batchBranchId,
          itemId: batchItemId,
          batchNumber,
          quantity: Number(batchQty),
          expiryDate: expiryDate ? new Date(expiryDate).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to add stock");
      toast.success("Stock batch recorded.");
      setBatchNumber("");
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add stock");
    } finally {
      setSavingBatch(false);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setTransferring(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TRANSFER",
          sourceBatchId,
          targetBranchId,
          quantity: Number(transferQty),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Transfer failed");
      toast.success("Inter-branch stock transfer completed.");
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer error");
    } finally {
      setTransferring(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Branch Transfers"
        description="Manage clinic supplies, medication catalog, batch quantities, and inter-branch stock transfers."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {canCreate && (
          <Card>
            <CardHeader>
              <CardTitle>Add Catalog Item</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateItem} className="space-y-3">
                <Input
                  required
                  placeholder="SKU (e.g., MED-AUG-625)"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
                <Input
                  required
                  placeholder="Item Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    required
                    placeholder="Category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Unit (box/tab)"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  />
                </div>
                <Input
                  type="number"
                  min={0}
                  placeholder="Selling Price (PKR)"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(Number(e.target.value))}
                />
                <label className="flex items-center gap-2 text-xs text-[#111110]">
                  <Checkbox
                    checked={isMedication}
                    onCheckedChange={(v) => setIsMedication(Boolean(v))}
                  />
                  Pharmacy Medication (tracks expiry & dispensing)
                </label>
                <Button type="submit" className="w-full" disabled={savingItem}>
                  {savingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add Item"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {canCreate && (
          <Card>
            <CardHeader>
              <CardTitle>Receive Stock Batch</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddBatch} className="space-y-3">
                <Select value={batchBranchId} onValueChange={setBatchBranchId}>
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
                <Select value={batchItemId} onValueChange={setBatchItemId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Catalog item" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((it) => (
                      <SelectItem key={it.id} value={it.id}>
                        {it.sku} · {it.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    required
                    placeholder="Batch #"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                  />
                  <Input
                    type="number"
                    min={1}
                    required
                    placeholder="Qty"
                    value={batchQty}
                    onChange={(e) => setBatchQty(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Expiry Date (Optional)</Label>
                  <Input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={savingBatch || items.length === 0}
                >
                  {savingBatch ? <Loader2 className="h-4 w-4 animate-spin" /> : "Receive Stock"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {canManage && (
          <Card>
            <CardHeader>
              <CardTitle>Inter-Branch Transfer</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleTransfer} className="space-y-3">
                <Select value={sourceBatchId} onValueChange={setSourceBatchId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Source batch" />
                  </SelectTrigger>
                  <SelectContent>
                    {batches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.branch?.code}: {b.item?.name} ({b.quantity})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={targetBranchId} onValueChange={setTargetBranchId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Target branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min={1}
                  required
                  placeholder="Quantity"
                  value={transferQty}
                  onChange={(e) => setTransferQty(Number(e.target.value))}
                />
                <Button
                  type="submit"
                  variant="outline"
                  className="w-full"
                  disabled={transferring || batches.length === 0 || branches.length < 2}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  {transferring ? "Transferring..." : "Transfer Stock"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Branch Stock Batches ({batches.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {batches.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No stock batches recorded"
              description="Add catalog items and receive stock batches above to track branch inventory."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="rounded-md border border-border bg-[#FAF8F4]/70 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#111110] truncate">
                      {b.item?.name ?? "Item"}
                    </span>
                    <Badge variant="info" className="text-[10px]">
                      {b.branch?.code ?? "Branch"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#57534A]">
                    <span className="font-mono">Batch: {b.batchNumber}</span>
                    <span className="font-heading text-sm font-medium tabular-nums text-[#111110]">
                      {b.quantity} {b.item?.unit ?? "pcs"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
