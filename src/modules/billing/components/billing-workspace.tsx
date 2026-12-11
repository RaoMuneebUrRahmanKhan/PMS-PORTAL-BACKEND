"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Receipt,
  Plus,
  Trash2,
  Loader2,
  Printer,
  CreditCard,
  Banknote,
  RotateCcw,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";
import { calculateInvoiceTotals } from "../calculations";

export interface InvoiceRecord {
  id: string;
  invoiceCode: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  notes: string | null;
  createdAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string; phone: string } | null;
  branch: { id: string; code: string; name: string } | null;
  items: {
    id: string;
    description: string;
    toothNumber: string | null;
    quantity: number;
    unitPrice: number;
    discount: number;
    lineTotal: number;
  }[];
  payments: {
    id: string;
    amount: number;
    method: string;
    referenceNumber: string | null;
    isRefund: boolean;
    paidAt: string | Date;
  }[];
}

interface BillingWorkspaceProps {
  patients: { id: string; patientCode: string; firstName: string; lastName: string }[];
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  initialInvoices: InvoiceRecord[];
  canCreate: boolean;
  canEdit: boolean;
}

export function BillingWorkspace({
  patients,
  branches,
  defaultBranchId,
  initialInvoices,
  canCreate,
  canEdit,
}: BillingWorkspaceProps) {
  const router = useRouter();
  const [invoices, setInvoices] = React.useState(initialInvoices);
  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [invoiceDiscount, setInvoiceDiscount] = React.useState(0);
  const [items, setItems] = React.useState([
    { description: "Dental Consultation", toothNumber: "", quantity: 1, unitPrice: 2500, discount: 0 },
  ]);
  const [creating, setCreating] = React.useState(false);

  // Payment modal state
  const [activeInvoice, setActiveInvoice] = React.useState<InvoiceRecord | null>(null);
  const [payAmount, setPayAmount] = React.useState(0);
  const [payMethod, setPayMethod] = React.useState<"CASH" | "CARD" | "BANK_TRANSFER" | "ONLINE" | "INSURANCE">("CASH");
  const [payRef, setPayRef] = React.useState("");
  const [isRefund, setIsRefund] = React.useState(false);
  const [paying, setPaying] = React.useState(false);

  const totals = calculateInvoiceTotals({ items, invoiceDiscount, tax: 0 });
  const totalBilled = invoices.reduce((s, i) => s + i.total, 0);
  const totalCollected = invoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalOutstanding = invoices.reduce((s, i) => s + i.balanceDue, 0);

  async function refreshInvoices() {
    const res = await fetch("/api/billing");
    if (res.ok) {
      const json = await res.json();
      setInvoices(json.items ?? []);
    }
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !branchId) {
      toast.error("Select patient and branch.");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          branchId,
          invoiceDiscount: Number(invoiceDiscount || 0),
          tax: 0,
          items: items.map((it) => ({
            description: it.description,
            toothNumber: it.toothNumber || null,
            quantity: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0),
            discount: Number(it.discount || 0),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to create invoice");

      toast.success(`Issued invoice ${data.invoiceCode} (PKR ${Number(data.total).toLocaleString()})`);
      setItems([{ description: "", toothNumber: "", quantity: 1, unitPrice: 2500, discount: 0 }]);
      setInvoiceDiscount(0);
      await refreshInvoices();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not issue invoice");
    } finally {
      setCreating(false);
    }
  }

  function openPaymentDialog(inv: InvoiceRecord, refundMode = false) {
    setActiveInvoice(inv);
    setIsRefund(refundMode);
    setPayAmount(refundMode ? inv.paidAmount : inv.balanceDue);
    setPayMethod("CASH");
    setPayRef("");
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInvoice) return;
    setPaying(true);
    try {
      const res = await fetch(`/api/billing/${activeInvoice.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          referenceNumber: payRef || null,
          isRefund,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Payment failed");

      toast.success(
        `${isRefund ? "Refunded" : "Recorded"} PKR ${Number(payAmount).toLocaleString()} · Status: ${data.status}`
      );
      setActiveInvoice(null);
      await refreshInvoices();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment error");
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing & Payments"
        description="Issue itemized patient invoices, record partial payments or refunds, and track outstanding balances."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Billed"
          value={`PKR ${totalBilled.toLocaleString()}`}
          subtitle={`${invoices.length} invoice(s) in scope`}
          icon={Receipt}
        />
        <StatCard
          title="Collected"
          value={`PKR ${totalCollected.toLocaleString()}`}
          subtitle="Net payments received"
          icon={Banknote}
        />
        <StatCard
          title="Outstanding Balance"
          value={`PKR ${totalOutstanding.toLocaleString()}`}
          subtitle="Pending patient receivables"
          icon={CreditCard}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {canCreate && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Create Invoice</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateInvoice} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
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

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Label>Line Items</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setItems((prev) => [
                          ...prev,
                          { description: "", toothNumber: "", quantity: 1, unitPrice: 0, discount: 0 },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Item
                    </Button>
                  </div>
                  {items.map((it, idx) => (
                    <div
                      key={idx}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#57534A]">
                          Item #{idx + 1}
                        </span>
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-rose-700"
                            onClick={() =>
                              setItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      <Input
                        required
                        placeholder="Procedure or item description"
                        value={it.description}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx].description = e.target.value;
                          setItems(next);
                        }}
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <Input
                          type="number"
                          min={1}
                          placeholder="Qty"
                          value={it.quantity}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].quantity = Number(e.target.value);
                            setItems(next);
                          }}
                        />
                        <Input
                          type="number"
                          min={0}
                          placeholder="Price (PKR)"
                          value={it.unitPrice}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].unitPrice = Number(e.target.value);
                            setItems(next);
                          }}
                        />
                        <Input
                          type="number"
                          min={0}
                          placeholder="Discount"
                          value={it.discount}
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

                <div className="grid grid-cols-2 gap-3 items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="invDiscount">Invoice Discount (PKR)</Label>
                    <Input
                      id="invDiscount"
                      type="number"
                      min={0}
                      value={invoiceDiscount}
                      onChange={(e) => setInvoiceDiscount(Number(e.target.value))}
                    />
                  </div>
                  <div className="rounded-md border border-border bg-[#FAF5EB] px-3 py-2 text-right">
                    <div className="text-[11px] uppercase tracking-wider text-[#57534A]">
                      Net Total
                    </div>
                    <div className="font-heading text-base font-medium tabular-nums text-[#111110]">
                      PKR {totals.total.toLocaleString()}
                    </div>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={creating}>
                  {creating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Issuing...
                    </>
                  ) : (
                    "Issue Invoice"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className={canCreate ? "lg:col-span-7" : "lg:col-span-12"}>
          <CardHeader>
            <CardTitle>Invoices & Ledger ({invoices.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No invoices issued yet"
                description="Issued patient invoices, payments, and balances will appear here."
              />
            ) : (
              <div className="space-y-3">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="rounded-md border border-border bg-[#FAF8F4]/70 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="info" className="font-mono tabular-nums">
                          {inv.invoiceCode}
                        </Badge>
                        <Badge
                          variant={
                            inv.status === "PAID"
                              ? "success"
                              : inv.status === "PARTIALLY_PAID"
                                ? "warning"
                                : inv.status === "REFUNDED"
                                  ? "destructive"
                                  : "outline"
                          }
                        >
                          {inv.status}
                        </Badge>
                        {inv.branch && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {inv.branch.code}
                          </Badge>
                        )}
                      </div>
                      <span className="text-xs tabular-nums text-[#57534A]">
                        {formatDateTime(inv.createdAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#111110] font-medium">
                        {inv.patient
                          ? `${inv.patient.patientCode} · ${inv.patient.firstName} ${inv.patient.lastName}`
                          : "Patient"}
                      </span>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span>Total: PKR {inv.total.toLocaleString()}</span>
                        <span className="text-emerald-700">
                          Paid: PKR {inv.paidAmount.toLocaleString()}
                        </span>
                        <span className="font-semibold text-[#111110]">
                          Due: PKR {inv.balanceDue.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-border/60">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => window.print()}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print Receipt
                      </Button>
                      {canEdit && inv.paidAmount > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openPaymentDialog(inv, true)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Refund
                        </Button>
                      )}
                      {canEdit && inv.balanceDue > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openPaymentDialog(inv, false)}
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          Record Payment
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(activeInvoice)} onOpenChange={(o) => !o && setActiveInvoice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isRefund ? "Record Refund" : "Record Payment"} · {activeInvoice?.invoiceCode}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="payAmount">Amount (PKR)</Label>
              <Input
                id="payAmount"
                type="number"
                min={1}
                max={isRefund ? activeInvoice?.paidAmount : activeInvoice?.balanceDue}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select
                value={payMethod}
                onValueChange={(v) => setPayMethod(v as typeof payMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASH">Cash</SelectItem>
                  <SelectItem value="CARD">Debit / Credit Card</SelectItem>
                  <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                  <SelectItem value="ONLINE">Online Payment</SelectItem>
                  <SelectItem value="INSURANCE">Insurance</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payRef">Reference / Receipt # (Optional)</Label>
              <Input
                id="payRef"
                placeholder="Transaction or slip reference"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={paying}>
              {paying ? "Processing..." : isRefund ? "Confirm Refund" : "Confirm Payment"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
