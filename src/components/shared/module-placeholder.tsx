import Link from "next/link";
import { CheckCircle2, ShieldCheck, ArrowRight, Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import type { PlannedModuleConfig } from "@/modules/roadmap";

interface ModulePlaceholderProps {
  moduleConfig: PlannedModuleConfig;
  activeBranchLabel: string;
}

export function ModulePlaceholder({
  moduleConfig,
  activeBranchLabel,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={moduleConfig.title}
        description={moduleConfig.summary}
        badge={
          <Badge variant="info">
            Clinical Module
          </Badge>
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">
              Back to Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        }
      />

      <Card className="border-border bg-white shadow-none">
        <CardHeader className="border-b border-border/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{moduleConfig.title} Workspace</CardTitle>
              <CardDescription className="mt-1">
                Scoped clinical workflow for {activeBranchLabel}.
              </CardDescription>
            </div>
            <Badge variant="outline" className="gap-1.5 py-1">
              <Building2 className="h-3.5 w-3.5 text-[#9B7C44]" />
              {activeBranchLabel}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 pt-6 md:grid-cols-2">
          <div className="space-y-3">
            <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#57534A]">
              Module Capabilities
            </h4>
            <ul className="space-y-2.5">
              {moduleConfig.plannedCapabilities.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#111110]">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#9B7C44]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 rounded-md border border-border bg-[#FAF8F4] p-4">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#9B7C44]">
              <ShieldCheck className="h-4 w-4" />
              Governance & Data Readiness
            </div>
            <ul className="space-y-2.5">
              {moduleConfig.dataModelReadiness.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#111110]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#9B7C44] mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
