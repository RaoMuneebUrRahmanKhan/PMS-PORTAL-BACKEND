"use client";

import * as React from "react";
import { toast } from "sonner";
import { Check, RotateCcw, Stethoscope, UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ADULT_TEETH,
  TOOTH_CONDITIONS,
  TOOTH_SURFACES,
  formatToothCode,
  type ToothCondition,
  type ToothDefinition,
  type ToothNumberingSystem,
  type ToothSurface,
} from "../tooth-chart";

export interface OdontogramPatientOption {
  id: string;
  patientCode: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export interface ChartedToothState {
  condition: ToothCondition;
  surfaces: ToothSurface[];
  notes: string;
  updatedAt: string;
}

interface OdontogramChartProps {
  patients: OdontogramPatientOption[];
  defaultBranchId: string;
  defaultNumberingSystem?: ToothNumberingSystem;
  canEdit: boolean;
  activeBranchLabel: string;
}

export function OdontogramChart({
  patients,
  defaultBranchId,
  defaultNumberingSystem = "FDI",
  canEdit,
  activeBranchLabel,
}: OdontogramChartProps) {
  const [selectedPatientId, setSelectedPatientId] = React.useState<string>(
    patients[0]?.id ?? ""
  );
  const [saving, setSaving] = React.useState(false);
  const [numberingSystem, setNumberingSystem] =
    React.useState<ToothNumberingSystem>(defaultNumberingSystem);
  const [selectedToothFdi, setSelectedToothFdi] = React.useState<string>("16");
  const [chartByPatient, setChartByPatient] = React.useState<
    Record<string, Record<string, ChartedToothState>>
  >({});

  const [draftCondition, setDraftCondition] =
    React.useState<ToothCondition>("HEALTHY");
  const [draftSurfaces, setDraftSurfaces] = React.useState<ToothSurface[]>([]);
  const [draftNotes, setDraftNotes] = React.useState<string>("");

  const currentPatientChart = React.useMemo(
    () => chartByPatient[selectedPatientId] ?? {},
    [chartByPatient, selectedPatientId]
  );

  const selectedTooth = React.useMemo(
    () => ADULT_TEETH.find((t) => t.fdi === selectedToothFdi) ?? ADULT_TEETH[0],
    [selectedToothFdi]
  );

  React.useEffect(() => {
    if (!selectedPatientId) return;
    let cancelled = false;
    fetch(`/api/odontogram?patientId=${encodeURIComponent(selectedPatientId)}`)
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data) => {
        if (cancelled) return;
        const map: Record<string, ChartedToothState> = {};
        for (const entry of data.items ?? []) {
          if (!map[entry.toothNumber]) {
            map[entry.toothNumber] = {
              condition: entry.condition as ToothCondition,
              surfaces: entry.surface
                ? (String(entry.surface).split(",").filter(Boolean) as ToothSurface[])
                : [],
              notes: entry.notes ?? "",
              updatedAt: entry.updatedAt ?? new Date().toISOString(),
            };
          }
        }
        setChartByPatient((prev) => ({ ...prev, [selectedPatientId]: map }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedPatientId]);

  React.useEffect(() => {
    const existing = currentPatientChart[selectedToothFdi];
    if (existing) {
      setDraftCondition(existing.condition);
      setDraftSurfaces(existing.surfaces);
      setDraftNotes(existing.notes);
    } else {
      setDraftCondition("HEALTHY");
      setDraftSurfaces([]);
      setDraftNotes("");
    }
  }, [currentPatientChart, selectedToothFdi]);

  const upperRight = ADULT_TEETH.filter((t) => t.quadrant === 1);
  const upperLeft = ADULT_TEETH.filter((t) => t.quadrant === 2);
  const lowerRight = ADULT_TEETH.filter((t) => t.quadrant === 4);
  const lowerLeft = ADULT_TEETH.filter((t) => t.quadrant === 3);

  function toggleSurface(surface: ToothSurface) {
    setDraftSurfaces((prev) =>
      prev.includes(surface)
        ? prev.filter((s) => s !== surface)
        : [...prev, surface]
    );
  }

  async function handleSaveTooth() {
    if (!selectedPatientId) {
      toast.error("Please select a patient first.");
      return;
    }
    if (!defaultBranchId) {
      toast.error("Select an active branch context to save clinical records.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/odontogram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatientId,
          branchId: defaultBranchId,
          toothNumber: selectedToothFdi,
          surface: draftSurfaces.join(",") || null,
          condition: draftCondition,
          notes: draftNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to save tooth entry");
      }
      setChartByPatient((prev) => ({
        ...prev,
        [selectedPatientId]: {
          ...(prev[selectedPatientId] ?? {}),
          [selectedToothFdi]: {
            condition: draftCondition,
            surfaces: draftSurfaces,
            notes: draftNotes.trim(),
            updatedAt: data.updatedAt ?? new Date().toISOString(),
          },
        },
      }));
      const displayCode = formatToothCode(selectedTooth, numberingSystem);
      toast.success(
        `Saved Tooth ${displayCode} (${TOOTH_CONDITIONS[draftCondition].label})`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save tooth entry");
    } finally {
      setSaving(false);
    }
  }

  function handleResetTooth() {
    if (!selectedPatientId) return;
    setChartByPatient((prev) => {
      const nextPatient = { ...(prev[selectedPatientId] ?? {}) };
      delete nextPatient[selectedToothFdi];
      return { ...prev, [selectedPatientId]: nextPatient };
    });
    setDraftCondition("HEALTHY");
    setDraftSurfaces([]);
    setDraftNotes("");
    toast.success("Tooth entry reset to Healthy.");
  }

  const chartedEntries = Object.entries(currentPatientChart).filter(
    ([, state]) => state.condition !== "HEALTHY" || state.notes.length > 0
  );

  function renderToothButton(tooth: ToothDefinition) {
    const state = currentPatientChart[tooth.fdi];
    const condition = state?.condition ?? "HEALTHY";
    const meta = TOOTH_CONDITIONS[condition];
    const isSelected = tooth.fdi === selectedToothFdi;
    const code = formatToothCode(tooth, numberingSystem);

    return (
      <button
        key={tooth.fdi}
        type="button"
        onClick={() => setSelectedToothFdi(tooth.fdi)}
        title={`${code} — ${tooth.name} (${meta.label})`}
        className={`flex flex-col items-center justify-between rounded-md border px-1.5 py-2 text-xs transition-colors ${
          meta.fillClass
        } ${
          isSelected
            ? "ring-2 ring-[#9B7C44] ring-offset-1"
            : "hover:bg-[#FAF5EB]"
        }`}
      >
        <span className="font-mono text-[11px] font-semibold">{code}</span>
        <span className="mt-1 text-[10px] font-medium tracking-tight">
          {meta.shortLabel}
        </span>
        {state && state.surfaces.length > 0 ? (
          <span className="mt-0.5 text-[9px] text-slate-500">
            {state.surfaces.join("")}
          </span>
        ) : (
          <span className="mt-0.5 text-[9px] text-transparent">-</span>
        )}
      </button>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interactive Odontogram"
        description="Chairside tooth-by-tooth charting supporting FDI and Universal numbering."
        badge={
          <Badge variant="outline" className="font-normal">
            {activeBranchLabel}
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={numberingSystem === "FDI" ? "default" : "outline"}
              size="sm"
              onClick={() => setNumberingSystem("FDI")}
            >
              FDI (11–48)
            </Button>
            <Button
              type="button"
              variant={numberingSystem === "UNIVERSAL" ? "default" : "outline"}
              size="sm"
              onClick={() => setNumberingSystem("UNIVERSAL")}
            >
              Universal (1–32)
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <UserRound className="h-4 w-4 text-teal-600" />
              <Label htmlFor="odontogram-patient" className="text-sm font-medium">
                Active Patient
              </Label>
            </div>
            <select
              id="odontogram-patient"
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="h-9 w-full max-w-md rounded-md border border-input bg-background px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {patients.length === 0 ? (
                <option value="">No active patients found</option>
              ) : (
                patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} — {p.firstName} {p.lastName} ({p.phone})
                  </option>
                ))
              )}
            </select>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-teal-600" />
                Adult Dental Arch ({numberingSystem})
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Click any tooth to inspect or chart
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Upper Arch */}
            <div className="space-y-2">
              <div className="flex justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <span>Upper Right (Q1)</span>
                <span>Upper Left (Q2)</span>
              </div>
              <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-16">
                {upperRight.map(renderToothButton)}
                {upperLeft.map(renderToothButton)}
              </div>
            </div>

            <div className="border-t border-dashed border-slate-200" />

            {/* Lower Arch */}
            <div className="space-y-2">
              <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-16">
                {lowerRight.map(renderToothButton)}
                {lowerLeft.map(renderToothButton)}
              </div>
              <div className="flex justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <span>Lower Right (Q4)</span>
                <span>Lower Left (Q3)</span>
              </div>
            </div>

            {/* Condition Legend */}
            <div className="flex flex-wrap gap-1.5 pt-2 border-t">
              {(Object.keys(TOOTH_CONDITIONS) as ToothCondition[]).map((key) => (
                <span
                  key={key}
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${TOOTH_CONDITIONS[key].badgeClass}`}
                >
                  {TOOTH_CONDITIONS[key].shortLabel}: {TOOTH_CONDITIONS[key].label}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Tooth Inspector & Editor */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Tooth {formatToothCode(selectedTooth, numberingSystem)}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {selectedTooth.name} · {selectedTooth.type}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tooth-condition" className="text-xs font-medium">
                Clinical Condition
              </Label>
              <select
                id="tooth-condition"
                disabled={!canEdit}
                value={draftCondition}
                onChange={(e) =>
                  setDraftCondition(e.target.value as ToothCondition)
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:opacity-60"
              >
                {(Object.keys(TOOTH_CONDITIONS) as ToothCondition[]).map((c) => (
                  <option key={c} value={c}>
                    {TOOTH_CONDITIONS[c].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Affected Surfaces</Label>
              <div className="flex flex-wrap gap-1.5">
                {TOOTH_SURFACES.map((s) => {
                  const active = draftSurfaces.includes(s.code);
                  return (
                    <Button
                      key={s.code}
                      type="button"
                      size="sm"
                      disabled={!canEdit}
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleSurface(s.code)}
                      title={s.label}
                      className="h-7 px-2.5 text-xs"
                    >
                      {s.code}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tooth-notes" className="text-xs font-medium">
                Clinical Notes
              </Label>
              <Textarea
                id="tooth-notes"
                disabled={!canEdit}
                rows={3}
                placeholder="e.g., Deep occlusal caries, recommend composite restoration..."
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
              />
            </div>

            {canEdit && (
              <div className="flex items-center gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveTooth}
                  disabled={saving}
                  className="flex-1"
                >
                  <Check className="mr-1.5 h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save Tooth Entry"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetTooth}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charted Findings Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Charted Findings ({chartedEntries.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {chartedEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No abnormal findings charted for this patient yet. Select a tooth above to record conditions.
            </p>
          ) : (
            <div className="divide-y">
              {chartedEntries.map(([fdi, state]) => {
                const def = ADULT_TEETH.find((t) => t.fdi === fdi);
                const code = def ? formatToothCode(def, numberingSystem) : fdi;
                const cond = TOOTH_CONDITIONS[state.condition];
                return (
                  <div
                    key={fdi}
                    className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold">
                        #{code}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-xs font-medium ${cond.badgeClass}`}
                      >
                        {cond.label}
                      </span>
                      {state.surfaces.length > 0 && (
                        <span className="text-xs text-muted-foreground">
                          Surfaces: {state.surfaces.join(", ")}
                        </span>
                      )}
                    </div>
                    {state.notes && (
                      <p className="text-xs text-slate-600">{state.notes}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
