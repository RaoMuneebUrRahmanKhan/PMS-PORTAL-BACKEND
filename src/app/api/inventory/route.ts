import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError, ValidationError } from "@/lib/errors";
import {
  addBatchStockSchema,
  createInventoryItemSchema,
  transferStockSchema,
} from "@/modules/inventory/schemas";
import {
  addInventoryBatch,
  createInventoryItem,
  listInventoryOverview,
  transferBranchStock,
} from "@/modules/inventory/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("inventory:view");
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") || undefined;
    const data = await listInventoryOverview(ctx, { branchId });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const meta = extractRequestMeta(request.headers);

    if (body.action === "ADD_BATCH") {
      const input = addBatchStockSchema.parse(body);
      const ctx = await requirePermission("inventory:create", {
        branchId: input.branchId,
      });
      return NextResponse.json(await addInventoryBatch(ctx, input, meta), {
        status: 201,
      });
    }

    if (body.action === "TRANSFER") {
      const input = transferStockSchema.parse(body);
      const ctx = await requirePermission("inventory:manage", {
        branchId: input.targetBranchId,
      });
      return NextResponse.json(await transferBranchStock(ctx, input, meta), {
        status: 201,
      });
    }

    if (body.action === "CREATE_ITEM" || !body.action) {
      const input = createInventoryItemSchema.parse(body);
      const ctx = await requirePermission("inventory:create");
      return NextResponse.json(await createInventoryItem(ctx, input, meta), {
        status: 201,
      });
    }

    throw new ValidationError("Unsupported inventory action.");
  } catch (err) {
    return handleApiError(err);
  }
}
