"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Bell,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileText,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { NotificationChannel } from "../templates";

export interface NotificationLogItem {
  id: string;
  channel: NotificationChannel;
  recipient: string;
  message: string;
  status: "PENDING" | "SENT" | "DELIVERED" | "FAILED";
  providerMessageId: string | null;
  errorMessage: string | null;
  sentAt: string | Date | null;
  createdAt: string | Date;
  patient: { id: string; patientCode: string; firstName: string; lastName: string } | null;
  branch: { id: string; code: string; name: string } | null;
  appointment: { id: string; appointmentCode: string } | null;
}

export interface NotificationTemplateItem {
  id: string;
  code: "APPOINTMENT_CONFIRMATION" | "APPOINTMENT_REMINDER_24H" | "FOLLOW_UP";
  name: string;
  channel: NotificationChannel;
  subject: string | null;
  body: string;
  isActive: boolean;
}

interface NotificationsWorkspaceProps {
  patients: { id: string; patientCode: string; firstName: string; lastName: string }[];
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  initialLogs: NotificationLogItem[];
  initialTemplates: NotificationTemplateItem[];
  canSend: boolean;
  canManage: boolean;
}

export function NotificationsWorkspace({
  patients,
  branches,
  defaultBranchId,
  initialLogs,
  initialTemplates,
  canSend,
  canManage,
}: NotificationsWorkspaceProps) {
  const router = useRouter();
  const [logs, setLogs] = React.useState(initialLogs);
  const [templates, setTemplates] = React.useState(initialTemplates);

  const [patientId, setPatientId] = React.useState(patients[0]?.id ?? "");
  const [branchId, setBranchId] = React.useState(defaultBranchId || branches[0]?.id || "");
  const [channel, setChannel] = React.useState<NotificationChannel>("WHATSAPP");
  const [templateCode, setTemplateCode] = React.useState<
    "APPOINTMENT_CONFIRMATION" | "APPOINTMENT_REMINDER_24H" | "FOLLOW_UP"
  >("APPOINTMENT_REMINDER_24H");
  const [customMessage, setCustomMessage] = React.useState("");
  const [sending, setSending] = React.useState(false);

  const [editingTpl, setEditingTpl] = React.useState<NotificationTemplateItem | null>(
    initialTemplates[0] ?? null
  );
  const [savingTpl, setSavingTpl] = React.useState(false);

  async function refreshAll() {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const json = await res.json();
      setLogs(json.logs ?? []);
      setTemplates(json.templates ?? []);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !branchId) {
      toast.error("Select patient and branch.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          branchId,
          channel,
          templateCode,
          customMessage: customMessage.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to send notification");
      }
      toast.success(
        data.status === "SENT"
          ? `${channel} notification sent to ${data.recipient}`
          : `Delivery failed: ${data.error ?? "Unknown error"}`
      );
      setCustomMessage("");
      await refreshAll();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send notification");
    } finally {
      setSending(false);
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTpl) return;
    setSavingTpl(true);
    try {
      const res = await fetch("/api/notifications/templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: editingTpl.code,
          name: editingTpl.name,
          channel: editingTpl.channel,
          subject: editingTpl.subject,
          body: editingTpl.body,
          isActive: editingTpl.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to save template");
      }
      toast.success(`Saved ${editingTpl.channel} template for ${editingTpl.code}`);
      await refreshAll();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingTpl(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Reminders"
        description="Automated appointment confirmations, follow-up reminders, and patient delivery logs across WhatsApp, SMS, and Email."
      />

      <Tabs defaultValue="logs" className="space-y-4">
        <TabsList>
          <TabsTrigger value="logs" className="gap-1.5">
            <Bell className="h-4 w-4" />
            Delivery Logs ({logs.length})
          </TabsTrigger>
          <TabsTrigger value="templates" className="gap-1.5">
            <FileText className="h-4 w-4" />
            Templates ({templates.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="logs" className="grid gap-6 lg:grid-cols-12">
          {canSend && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Send Patient Notification</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSend} className="space-y-4">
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

                  <div className="grid grid-cols-2 gap-3">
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
                    <div className="space-y-1.5">
                      <Label>Channel</Label>
                      <Select
                        value={channel}
                        onValueChange={(v) => setChannel(v as NotificationChannel)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                          <SelectItem value="SMS">SMS</SelectItem>
                          <SelectItem value="EMAIL">Email</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Template</Label>
                    <Select
                      value={templateCode}
                      onValueChange={(v) =>
                        setTemplateCode(
                          v as "APPOINTMENT_CONFIRMATION" | "APPOINTMENT_REMINDER_24H" | "FOLLOW_UP"
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="APPOINTMENT_CONFIRMATION">
                          Appointment Confirmation
                        </SelectItem>
                        <SelectItem value="APPOINTMENT_REMINDER_24H">
                          24-Hour Reminder
                        </SelectItem>
                        <SelectItem value="FOLLOW_UP">Post-Visit Follow-Up</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="customMsg">Custom Message (Optional)</Label>
                    <Textarea
                      id="customMsg"
                      rows={3}
                      placeholder="Leave blank to use the selected template..."
                      value={customMessage}
                      onChange={(e) => setCustomMessage(e.target.value)}
                    />
                  </div>

                  <Button type="submit" className="w-full" disabled={sending}>
                    {sending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Send Notification
                      </>
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className={canSend ? "lg:col-span-7" : "lg:col-span-12"}>
            <CardHeader>
              <CardTitle>Notification Delivery Log</CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <EmptyState
                  icon={Bell}
                  title="No notifications sent yet"
                  description="Appointment confirmations, reminders, and follow-ups appear here."
                />
              ) : (
                <div className="space-y-3">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-md border border-border bg-[#FAF8F4]/70 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="info" className="text-[10px]">
                            {log.channel}
                          </Badge>
                          <Badge
                            variant={log.status === "SENT" ? "success" : "destructive"}
                            className="text-[10px]"
                          >
                            {log.status === "SENT" ? (
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                            ) : (
                              <AlertCircle className="h-3 w-3 mr-1" />
                            )}
                            {log.status}
                          </Badge>
                          {log.branch && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {log.branch.code}
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs tabular-nums text-[#57534A]">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      <div className="text-xs text-[#57534A]">
                        To: <span className="font-mono text-[#111110]">{log.recipient}</span>
                        {log.patient
                          ? ` (${log.patient.patientCode} · ${log.patient.firstName} ${log.patient.lastName})`
                          : ""}
                      </div>
                      <p className="text-xs text-[#111110] leading-relaxed">
                        {log.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates">
          <Card>
            <CardHeader>
              <CardTitle>Message Templates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {editingTpl && (
                <form onSubmit={handleSaveTemplate} className="space-y-4 max-w-2xl">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Template</Label>
                      <Select
                        value={editingTpl.code}
                        onValueChange={(code) => {
                          const found = templates.find((t) => t.code === code);
                          if (found) setEditingTpl(found);
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.map((t) => (
                            <SelectItem key={t.id} value={t.code}>
                              {t.code.replace(/_/g, " ")}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Channel</Label>
                      <Select
                        value={editingTpl.channel}
                        onValueChange={(ch) =>
                          setEditingTpl({
                            ...editingTpl,
                            channel: ch as NotificationChannel,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                          <SelectItem value="SMS">SMS</SelectItem>
                          <SelectItem value="EMAIL">Email</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tplBody">Template Body</Label>
                    <Textarea
                      id="tplBody"
                      rows={4}
                      value={editingTpl.body}
                      onChange={(e) =>
                        setEditingTpl({ ...editingTpl, body: e.target.value })
                      }
                      disabled={!canManage}
                    />
                    <p className="text-[11px] text-[#57534A]">
                      Variables: {"{{patientName}}"}, {"{{doctorName}}"}, {"{{branchName}}"},{" "}
                      {"{{appointmentCode}}"}, {"{{appointmentDate}}"}, {"{{appointmentTime}}"}
                    </p>
                  </div>
                  {canManage && (
                    <Button type="submit" disabled={savingTpl}>
                      {savingTpl ? "Saving..." : "Save Template"}
                    </Button>
                  )}
                </form>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
