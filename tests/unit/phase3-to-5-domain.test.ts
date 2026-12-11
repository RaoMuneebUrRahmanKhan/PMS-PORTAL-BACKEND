import { describe, it, expect } from "vitest";
import { escapeCsvCell } from "@/lib/utils";
import {
  buildLocalDateTime,
  getDateKeyInTimeZone,
  getDayBoundsInTimeZone,
  getDayOfWeekInTimeZone,
  getTimeInMinutesInTimeZone,
} from "@/modules/appointments/slots";
import { ADULT_TEETH, formatToothCode } from "@/modules/dental-emr/tooth-chart";
import {
  applyPaymentToInvoice,
  calculateInvoiceTotals,
} from "@/modules/billing/calculations";
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  renderNotificationTemplate,
} from "@/modules/notifications/templates";

describe("Security & Timezone Hardening", () => {
  it("escapes CSV formula injection prefixes", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("Normal text")).toBe("Normal text");
  });

  it("builds exact UTC instants for Asia/Karachi (UTC+5) regardless of server TZ", () => {
    const dt = buildLocalDateTime("2026-12-11", 9 * 60 + 30, "Asia/Karachi");
    expect(dt.toISOString()).toBe("2026-12-11T04:30:00.000Z");
    expect(getDateKeyInTimeZone(dt, "Asia/Karachi")).toBe("2026-12-11");
    expect(getTimeInMinutesInTimeZone(dt, "Asia/Karachi")).toBe(9 * 60 + 30);
    expect(getDayOfWeekInTimeZone(dt, "Asia/Karachi")).toBe(5); // Friday

    const bounds = getDayBoundsInTimeZone("2026-12-11", "Asia/Karachi");
    expect(bounds.dayStart.toISOString()).toBe("2026-12-10T19:00:00.000Z");
    expect(bounds.dayEnd.toISOString()).toBe("2026-12-11T18:59:59.999Z");
    expect(bounds.dayOfWeek).toBe(5);
  });
});

describe("Phase 3–5 Domain Logic", () => {
  it("maps 32 adult teeth across FDI and Universal numbering", () => {
    expect(ADULT_TEETH).toHaveLength(32);
    const upperRightThirdMolar = ADULT_TEETH.find((t) => t.fdi === "18")!;
    expect(formatToothCode(upperRightThirdMolar, "FDI")).toBe("18");
    expect(formatToothCode(upperRightThirdMolar, "UNIVERSAL")).toBe("1");
  });

  it("calculates invoice totals and partial/full/refund payment transitions", () => {
    const totals = calculateInvoiceTotals({
      items: [
        { quantity: 1, unitPrice: 15000, discount: 1000 },
        { quantity: 2, unitPrice: 2500 },
      ],
      invoiceDiscount: 500,
      tax: 0,
    });
    expect(totals.subtotal).toBe(20000);
    expect(totals.discount).toBe(1500);
    expect(totals.total).toBe(18500);

    const partial = applyPaymentToInvoice({
      total: totals.total,
      currentPaidAmount: 0,
      paymentAmount: 10000,
    });
    expect(partial.status).toBe("PARTIALLY_PAID");
    expect(partial.balanceDue).toBe(8500);

    const paid = applyPaymentToInvoice({
      total: totals.total,
      currentPaidAmount: partial.paidAmount,
      paymentAmount: 8500,
    });
    expect(paid.status).toBe("PAID");
    expect(paid.balanceDue).toBe(0);

    expect(() =>
      applyPaymentToInvoice({
        total: totals.total,
        currentPaidAmount: paid.paidAmount,
        paymentAmount: 500,
      })
    ).toThrow("exceeds remaining balance");
  });

  it("renders appointment notification templates", () => {
    const msg = renderNotificationTemplate(
      DEFAULT_NOTIFICATION_TEMPLATES.APPOINTMENT_CONFIRMATION,
      {
        patientName: "Amina Tariq",
        doctorName: "Dr. Ayesha",
        branchName: "Gulberg Main Clinic",
        appointmentCode: "APT-000012",
        appointmentDate: "2026-12-12",
        appointmentTime: "10:30 AM",
      }
    );
    expect(msg).toContain("Amina Tariq");
    expect(msg).toContain("APT-000012");
    expect(msg).toContain("Dr. Ayesha");
  });
});
