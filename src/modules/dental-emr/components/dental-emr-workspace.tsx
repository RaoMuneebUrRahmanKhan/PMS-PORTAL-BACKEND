"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  FileHeart,
  Pill,
  Plus,
  Printer,
  Trash2,
  Loader2,
  Stethoscope,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";

export interface EmrPatientOption {
  id: string;
  patientCode: string;
  firstName: string;
  lastName: string;
}

export interface EmrDoctorOption {
  id: string;
  doctorCode: string;
  firstName: string;
  lastName: string;
  specialization: string;
}

export interface EmrBranchOption {
  id: string;
  code: string;
  name: string;
}

export interface ConsultationRecord {
  id: string;
  chiefComplaint: string;
  clinicalFindings: string | null;
  diagnosis: string | null;
  vitals: {
    bloodPressure?: string;
    pulseBpm?: number;
    temperatureC?: number;
  } | null;
  followUpNotes: string | null;
  createdAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string } | null;
  doctor: { id: string; firstName: string; lastName: string; specialization: string } | null;
  branch: { id: string; code: string; name: string } | null;
}

export interface PrescriptionRecord {
  id: string;
  prescriptionCode: string;
  diagnosis: string | null;
  notes: string | null;
  issuedAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string } | null;
  doctor: { id: string; firstName: string; lastName: string; qualifications: string } | null;
  branch: { id: string; code: string; name: string } | null;
  items: {
    id: string;
    medicationName: string;
    dosage: string;
    frequency: string;
    duration: string;
    route: string;
    instructions: string | null;
  }[];
}

interface DentalEmrWorkspaceProps {
  patients: EmrPatientOption[];
  doctors: EmrDoctorOption[];
  branches: EmrBranchOption[];
  defaultBranchId: string;
  initialConsultations: ConsultationRecord[];
  initialPrescriptions: PrescriptionRecord[];
  canCreate: boolean;
}

export function DentalEmrWorkspace({
  patients,
  doctors,
  branches,
  defaultBranchId,
  initialConsultations,
  initialPrescriptions,
  canCreate,
}: DentalEmrWorkspaceProps) {
  const router = useRouter();
  const [consultations, setConsultations] = React.useState(initialConsultations);
  const [prescriptions, setPrescriptions] = React.useState(initialPrescriptions);

  // Consultation form state
  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [doctorId, setDoctorId] = React.useState(doctors[0]?.id ?? "");
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [chiefComplaint, setChiefComplaint] = React.useState("");
  const [clinicalFindings, setClinicalFindings] = React.useState("");
  const [diagnosis, setDiagnosis] = React.useState("");
  const [bloodPressure, setBloodPressure] = React.useState("");
  const [pulseBpm, setPulseBpm] = React.useState("");
  const [followUpNotes, setFollowUpNotes] = React.useState("");
  const [savingConsultation, setSavingConsultation] = React.useState(false);

  // Prescription form state
  const [rxDiagnosis, setRxDiagnosis] = React.useState("");
  const [rxNotes, setRxNotes] = React.useState("");
  const [rxItems, setRxItems] = React.useState([
    {
      medicationName: "",
      dosage: "",
      frequency: "1 tab BD",
      duration: "5 days",
      route: "Oral",
      instructions: "",
    },
  ]);
  const [savingRx, setSavingRx] = React.useState(false);

  async function handleSaveConsultation(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !doctorId || !branchId) {
      toast.error("Select patient, doctor, and branch.");
      return;
    }
    setSavingConsultation(true);
    try {
      const vitals =
        bloodPressure || pulseBpm
          ? {
              ...(bloodPressure ? { bloodPressure } : {}),
              ...(pulseBpm ? { pulseBpm: Number(pulseBpm) } : {}),
            }
          : null;

      const res = await fetch("/api/dental-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          doctorId,
          branchId,
          chiefComplaint,
          clinicalFindings: clinicalFindings || null,
          diagnosis: diagnosis || null,
          vitals,
          followUpNotes: followUpNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to save consultation");
      }

      toast.success("Consultation note recorded.");
      setChiefComplaint("");
      setClinicalFindings("");
      setDiagnosis("");
      setBloodPressure("");
      setPulseBpm("");
      setFollowUpNotes("");

      const refreshed = await fetch("/api/dental-records");
      if (refreshed.ok) {
        const json = await refreshed.json();
        setConsultations(json.items ?? []);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save consultation");
    } finally {
      setSavingConsultation(false);
    }
  }

  function addRxItem() {
    setRxItems((prev) => [
      ...prev,
      {
        medicationName: "",
        dosage: "",
        frequency: "1 tab BD",
        duration: "5 days",
        route: "Oral",
        instructions: "",
      },
    ]);
  }

  function removeRxItem(idx: number) {
    setRxItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  }

  async function handleSaveRx(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !doctorId || !branchId) {
      toast.error("Select patient, doctor, and branch.");
      return;
    }
    setSavingRx(true);
    try {
      const res = await fetch("/api/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          doctorId,
          branchId,
          diagnosis: rxDiagnosis || null,
          notes: rxNotes || null,
          items: rxItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to issue prescription");
      }

      toast.success(`Issued digital prescription ${data.prescriptionCode}`);
      setRxDiagnosis("");
      setRxNotes("");
      setRxItems([
        {
          medicationName: "",
          dosage: "",
          frequency: "1 tab BD",
          duration: "5 days",
          route: "Oral",
          instructions: "",
        },
      ]);

      const refreshed = await fetch("/api/prescriptions");
      if (refreshed.ok) {
        const json = await refreshed.json();
        setPrescriptions(json.items ?? []);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not issue prescription");
    } finally {
      setSavingRx(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dental EMR & Prescriptions"
        description="Record chairside clinical consultations, vitals, diagnoses, and issue digital prescriptions."
      />

      {/* Shared Context Bar */}
      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-3">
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
          <div className="space-y-1.5">
            <Label>Attending Doctor</Label>
            <Select value={doctorId} onValueChange={setDoctorId}>
              <SelectTrigger>
                <SelectValue placeholder="Select doctor" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    Dr. {d.firstName} {d.lastName} ({d.specialization})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Branch</Label>
            <Select value={branchId} onValueChange={setBranchId}>
              <SelectTrigger>
                <SelectValue placeholder="Select branch" />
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
        </CardContent>
      </Card>

      <Tabs defaultValue="consultations" className="space-y-4">
        <TabsList>
          <TabsTrigger value="consultations" className="gap-1.5">
            <FileHeart className="h-4 w-4" />
            Consultations ({consultations.length})
          </TabsTrigger>
          <TabsTrigger value="prescriptions" className="gap-1.5">
            <Pill className="h-4 w-4" />
            Prescriptions ({prescriptions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="consultations" className="grid gap-6 lg:grid-cols-12">
          {canCreate && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>New Consultation Note</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveConsultation} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="chiefComplaint">Chief Complaint</Label>
                    <Input
                      id="chiefComplaint"
                      required
                      placeholder="e.g., Pain in lower right molar (#46)"
                      value={chiefComplaint}
                      onChange={(e) => setChiefComplaint(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="bp">Blood Pressure</Label>
                      <Input
                        id="bp"
                        placeholder="120/80"
                        value={bloodPressure}
                        onChange={(e) => setBloodPressure(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pulse">Pulse (BPM)</Label>
                      <Input
                        id="pulse"
                        type="number"
                        placeholder="72"
                        value={pulseBpm}
                        onChange={(e) => setPulseBpm(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="findings">Clinical Findings</Label>
                    <Textarea
                      id="findings"
                      rows={3}
                      placeholder="Examination observations, percussion, vitality..."
                      value={clinicalFindings}
                      onChange={(e) => setClinicalFindings(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="diagnosis">Diagnosis</Label>
                    <Input
                      id="diagnosis"
                      placeholder="e.g., Irreversible pulpitis #46"
                      value={diagnosis}
                      onChange={(e) => setDiagnosis(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="followUp">Follow-Up Instructions</Label>
                    <Textarea
                      id="followUp"
                      rows={2}
                      placeholder="Next visit plan or post-op instructions..."
                      value={followUpNotes}
                      onChange={(e) => setFollowUpNotes(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={savingConsultation}>
                    {savingConsultation ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      "Save Consultation Note"
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className={canCreate ? "lg:col-span-7" : "lg:col-span-12"}>
            <CardHeader>
              <CardTitle>Recent Clinical Consultations</CardTitle>
            </CardHeader>
            <CardContent>
              {consultations.length === 0 ? (
                <EmptyState
                  icon={Stethoscope}
                  title="No consultations recorded"
                  description="Chairside consultation notes will appear here chronologically."
                />
              ) : (
                <div className="space-y-3">
                  {consultations.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium text-sm text-[#111110]">
                          {c.chiefComplaint}
                        </div>
                        <div className="flex items-center gap-2">
                          {c.branch && (
                            <Badge variant="outline" className="text-[10px]">
                              {c.branch.code}
                            </Badge>
                          )}
                          <span className="text-xs tabular-nums text-[#57534A]">
                            {formatDateTime(c.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-[#57534A]">
                        {c.patient
                          ? `${c.patient.patientCode} · ${c.patient.firstName} ${c.patient.lastName}`
                          : "Patient"}{" "}
                        {c.doctor ? `· Dr. ${c.doctor.firstName} ${c.doctor.lastName}` : ""}
                      </div>
                      {c.diagnosis && (
                        <div className="text-xs text-[#111110]">
                          <span className="font-medium text-[#9B7C44]">Diagnosis:</span>{" "}
                          {c.diagnosis}
                        </div>
                      )}
                      {c.clinicalFindings && (
                        <p className="text-xs text-[#57534A] leading-relaxed">
                          {c.clinicalFindings}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prescriptions" className="grid gap-6 lg:grid-cols-12">
          {canCreate && (
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Issue Digital Prescription</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveRx} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="rxDiagnosis">Indication / Diagnosis</Label>
                    <Input
                      id="rxDiagnosis"
                      placeholder="e.g., Post-extraction analgesia & prophylaxis"
                      value={rxDiagnosis}
                      onChange={(e) => setRxDiagnosis(e.target.value)}
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Medications</Label>
                      <Button type="button" variant="outline" size="sm" onClick={addRxItem}>
                        <Plus className="h-3.5 w-3.5" />
                        Add Medicine
                      </Button>
                    </div>
                    {rxItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-border bg-[#FAF8F4]/70 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#57534A]">
                            Medication #{idx + 1}
                          </span>
                          {rxItems.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-rose-700"
                              onClick={() => removeRxItem(idx)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            required
                            placeholder="Medication (e.g., Augmentin)"
                            value={item.medicationName}
                            onChange={(e) => {
                              const next = [...rxItems];
                              next[idx].medicationName = e.target.value;
                              setRxItems(next);
                            }}
                          />
                          <Input
                            required
                            placeholder="Dosage (e.g., 625mg)"
                            value={item.dosage}
                            onChange={(e) => {
                              const next = [...rxItems];
                              next[idx].dosage = e.target.value;
                              setRxItems(next);
                            }}
                          />
                          <Input
                            required
                            placeholder="Frequency (e.g., 1 tab BD)"
                            value={item.frequency}
                            onChange={(e) => {
                              const next = [...rxItems];
                              next[idx].frequency = e.target.value;
                              setRxItems(next);
                            }}
                          />
                          <Input
                            required
                            placeholder="Duration (e.g., 5 days)"
                            value={item.duration}
                            onChange={(e) => {
                              const next = [...rxItems];
                              next[idx].duration = e.target.value;
                              setRxItems(next);
                            }}
                          />
                        </div>
                        <Input
                          placeholder="Instructions (e.g., After meals)"
                          value={item.instructions}
                          onChange={(e) => {
                            const next = [...rxItems];
                            next[idx].instructions = e.target.value;
                            setRxItems(next);
                          }}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rxNotes">General Notes</Label>
                    <Textarea
                      id="rxNotes"
                      rows={2}
                      placeholder="Precautions or allergy reminders..."
                      value={rxNotes}
                      onChange={(e) => setRxNotes(e.target.value)}
                    />
                  </div>

                  <Button type="submit" className="w-full" disabled={savingRx}>
                    {savingRx ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Issuing Rx...
                      </>
                    ) : (
                      "Issue Digital Prescription"
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className={canCreate ? "lg:col-span-6" : "lg:col-span-12"}>
            <CardHeader>
              <CardTitle>Issued Prescriptions</CardTitle>
            </CardHeader>
            <CardContent>
              {prescriptions.length === 0 ? (
                <EmptyState
                  icon={Pill}
                  title="No prescriptions issued"
                  description="Digital prescriptions issued to patients will appear here."
                />
              ) : (
                <div className="space-y-3">
                  {prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="info" className="font-mono tabular-nums">
                            {rx.prescriptionCode}
                          </Badge>
                          <span className="text-xs tabular-nums text-[#57534A]">
                            {formatDateTime(rx.issuedAt)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => window.print()}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print
                        </Button>
                      </div>
                      <div className="text-xs text-[#57534A]">
                        {rx.patient
                          ? `${rx.patient.patientCode} · ${rx.patient.firstName} ${rx.patient.lastName}`
                          : "Patient"}
                        {rx.doctor ? ` · Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}` : ""}
                      </div>
                      <ul className="space-y-1 border-t border-border/70 pt-2">
                        {rx.items.map((it) => (
                          <li key={it.id} className="text-xs text-[#111110]">
                            <span className="font-medium">{it.medicationName}</span>{" "}
                            {it.dosage} — {it.frequency} ({it.duration})
                            {it.instructions ? ` · ${it.instructions}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
