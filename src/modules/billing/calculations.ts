export type InvoiceStatus =
  | "DRAFT"
  | "ISSUED"
  | "PARTIALLY_PAID"
  | "PAID"
  | "OVERDUE"
  | "VOID"
  | "REFUNDED";

export interface InvoiceLineInput {
  quantity: number;
  unitPrice: number;
  discount?: number;
}

export interface InvoiceTotals {
  subtotal: number;
  lineDiscountTotal: number;
  discount: number;
  tax: number;
  total: number;
}

export function calculateInvoiceTotals(params: {
  items: InvoiceLineInput[];
  invoiceDiscount?: number;
  tax?: number;
}): InvoiceTotals {
  let subtotal = 0;
  let lineDiscountTotal = 0;

  for (const item of params.items) {
    const qty = Math.max(1, Math.floor(item.quantity));
    const unit = Math.max(0, Math.round(item.unitPrice));
    const lineGross = qty * unit;
    const lineDisc = Math.min(lineGross, Math.max(0, Math.round(item.discount ?? 0)));
    subtotal += lineGross;
    lineDiscountTotal += lineDisc;
  }

  const netBeforeInvoiceDiscount = Math.max(0, subtotal - lineDiscountTotal);
  const invoiceDiscount = Math.min(
    netBeforeInvoiceDiscount,
    Math.max(0, Math.round(params.invoiceDiscount ?? 0))
  );
  const taxable = Math.max(0, netBeforeInvoiceDiscount - invoiceDiscount);
  const tax = Math.max(0, Math.round(params.tax ?? 0));
  const total = taxable + tax;

  return {
    subtotal,
    lineDiscountTotal,
    discount: lineDiscountTotal + invoiceDiscount,
    tax,
    total,
  };
}

export function applyPaymentToInvoice(params: {
  total: number;
  currentPaidAmount: number;
  paymentAmount: number;
  isRefund?: boolean;
}): {
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
} {
  const { total, currentPaidAmount, paymentAmount, isRefund = false } = params;
  if (paymentAmount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }

  const nextPaid = isRefund
    ? currentPaidAmount - paymentAmount
    : currentPaidAmount + paymentAmount;

  if (nextPaid < 0) {
    throw new Error("Refund amount exceeds total paid amount.");
  }
  if (!isRefund && nextPaid > total) {
    throw new Error("Payment amount exceeds remaining balance due.");
  }

  const balanceDue = Math.max(0, total - nextPaid);

  let status: InvoiceStatus;
  if (isRefund && nextPaid === 0) {
    status = "REFUNDED";
  } else if (balanceDue === 0 && total > 0) {
    status = "PAID";
  } else if (nextPaid > 0) {
    status = "PARTIALLY_PAID";
  } else {
    status = "ISSUED";
  }

  return { paidAmount: nextPaid, balanceDue, status };
}
