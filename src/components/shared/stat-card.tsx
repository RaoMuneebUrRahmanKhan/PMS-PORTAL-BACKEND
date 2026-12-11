import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  tone?: "teal" | "blue" | "emerald" | "amber" | "slate";
}

const toneClasses: Record<NonNullable<StatCardProps["tone"]>, string> = {
  teal: "bg-[#FAF8F4] text-[#9B7C44] border-border",
  blue: "bg-[#FAF8F4] text-[#141413] border-border",
  emerald: "bg-[#FAF8F4] text-[#9B7C44] border-border",
  amber: "bg-[#FAF8F4] text-[#9B7C44] border-border",
  slate: "bg-[#FAF8F4] text-[#57534A] border-border",
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "teal",
}: StatCardProps) {
  return (
    <Card className="border-border bg-white shadow-none">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#57534A]">
              {title}
            </p>
            <p className="font-heading text-2xl font-medium tabular-nums tracking-tight text-[#111110]">
              {value}
            </p>
            {subtitle && (
              <p className="text-xs text-[#57534A] truncate">{subtitle}</p>
            )}
          </div>
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border",
              toneClasses[tone]
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
