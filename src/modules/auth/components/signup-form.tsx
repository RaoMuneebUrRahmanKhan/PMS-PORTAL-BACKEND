"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Lock,
  Mail,
  Phone,
  UserRound,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface SignupBranchOption {
  id: string;
  code: string;
  name: string;
  city: string;
}

const ROLE_OPTIONS = [
  { code: "DENTIST", label: "Dentist" },
  { code: "RECEPTIONIST", label: "Receptionist" },
  { code: "DENTAL_ASSISTANT", label: "Dental Assistant" },
  { code: "ACCOUNTANT", label: "Accountant" },
  { code: "PHARMACIST", label: "Pharmacist" },
  { code: "LAB_TECHNICIAN", label: "Lab Technician" },
] as const;

const signupFormSchema = z
  .object({
    firstName: z.string().trim().min(2, "First name is required"),
    lastName: z.string().trim().min(2, "Last name is required"),
    email: z.string().trim().email("Enter a valid work email address"),
    phone: z.string().trim().max(30).optional().or(z.literal("")),
    branchId: z.string().min(1, "Please select a clinic branch"),
    roleCode: z.enum([
      "DENTIST",
      "RECEPTIONIST",
      "DENTAL_ASSISTANT",
      "ACCOUNTANT",
      "PHARMACIST",
      "LAB_TECHNICIAN",
    ]),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type SignupFormValues = z.infer<typeof signupFormSchema>;

export function SignupForm({ branches }: { branches: SignupBranchOption[] }) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successInfo, setSuccessInfo] = React.useState<{
    employeeCode: string;
    message: string;
  } | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    void el.play().catch(() => {});
  }, []);

  const form = useForm<SignupFormValues>({
    resolver: zodResolver(signupFormSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      branchId: branches[0]?.id ?? "",
      roleCode: "DENTIST",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: SignupFormValues) {
    setServerError(null);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          phone: values.phone,
          branchId: values.branchId,
          roleCode: values.roleCode,
          password: values.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error?.message ?? "Could not complete registration."
        );
      }
      setSuccessInfo({
        employeeCode: data.employeeCode,
        message: data.message,
      });
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Unable to submit registration."
      );
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Left Cinematic Video Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-[#090908] p-12 text-[#FAF8F4] relative overflow-hidden border-r border-[#C9A96E]/20">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover object-center brightness-[1.06] contrast-[1.06] saturate-[1.06]"
          src="/videos/hero-section-video.mp4"
          poster="/images/hero-poster.webp"
          autoPlay
          muted
          loop
          playsInline
          disablePictureInPicture
          preload="auto"
          aria-label="DaVinci Dental showcase video"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#090908]/65 via-[#090908]/20 to-[#090908]/85 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090908]/65 via-transparent to-[#090908]/35 pointer-events-none" />
        <div className="absolute -bottom-32 -left-20 h-[360px] w-[360px] rounded-full bg-[#C9A96E]/10 blur-[120px] pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3.5 dv-reveal">
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[18%] border border-[#C9A96E]/50 bg-[#141413] shadow-[0_0_16px_rgba(201,169,110,0.18)]">
            <Image
              src="/images/davinci-logo.jpg"
              alt="DaVinci Dental"
              fill
              sizes="40px"
              className="object-cover"
              priority
            />
          </div>
          <div>
            <div className="font-heading text-lg font-medium uppercase tracking-[0.2em] text-[#FAF8F4]">
              DaVinci Dental
            </div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#DFC38C]/90">
              Patient Management Portal
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-5 max-w-lg dv-reveal-delay-1">
          <div className="h-px w-12 bg-[#C9A96E]" />
          <h1 className="font-heading text-4xl xl:text-5xl font-medium uppercase tracking-[0.04em] leading-[1.08] text-[#FAF8F4]">
            Join Your DaVinci Clinic Branch.
          </h1>
          <p className="text-[#FAF8F4]/80 text-sm leading-relaxed max-w-md">
            Register your staff profile. Clinic administrators review and activate
            new accounts under Staff & Users.
          </p>
        </div>

        <div className="relative z-10 text-xs text-[#FAF8F4]/65 flex items-center justify-between border-t border-[#C9A96E]/20 pt-5 dv-reveal-delay-2">
          <span>DaVinci Dental Clinics · Staff Portal</span>
        </div>
      </div>

      {/* Right Sign-Up Form */}
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 bg-[#FAF8F4] dv-reveal">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3 pb-2">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[18%] border border-[#C9A96E]/50 bg-[#141413]">
              <Image
                src="/images/davinci-logo.jpg"
                alt="DaVinci Dental"
                fill
                sizes="40px"
                className="object-cover"
                priority
              />
            </div>
            <div>
              <div className="font-heading text-base font-medium uppercase tracking-[0.14em] text-[#111110]">
                DaVinci Dental
              </div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#9B7C44]">
                Patient Management Portal
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="h-px w-10 bg-[#C9A96E]" />
            <h2 className="font-heading text-2xl font-medium uppercase tracking-[0.05em] text-[#111110]">
              Create a staff account
            </h2>
            <p className="text-sm text-[#57534A]">
              Submit your details to request clinic portal access.
            </p>
          </div>

          {serverError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <Card>
            <CardContent className="p-6">
              {successInfo ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-md border border-[#C9A96E]/40 bg-[#FAF5EB] p-4">
                    <CheckCircle2 className="h-5 w-5 text-[#9B7C44] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[#111110]">
                        Registration Submitted ({successInfo.employeeCode})
                      </p>
                      <p className="text-xs text-[#57534A] leading-relaxed">
                        {successInfo.message}
                      </p>
                    </div>
                  </div>
                  <Button asChild className="w-full h-10">
                    <Link href="/login">
                      <ArrowLeft className="h-4 w-4" />
                      Return to Sign In
                    </Link>
                  </Button>
                </div>
              ) : (
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="firstName">First Name</Label>
                      <div className="relative">
                        <UserRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="firstName"
                          placeholder="Humna"
                          className="pl-9"
                          {...form.register("firstName")}
                        />
                      </div>
                      {form.formState.errors.firstName && (
                        <p className="text-xs text-rose-600">
                          {form.formState.errors.firstName.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="lastName">Last Name</Label>
                      <Input
                        id="lastName"
                        placeholder="DaVinci"
                        {...form.register("lastName")}
                      />
                      {form.formState.errors.lastName && (
                        <p className="text-xs text-rose-600">
                          {form.formState.errors.lastName.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="email">Work Email</Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="dr.humna@davincidental.pk"
                        className="pl-9"
                        {...form.register("email")}
                      />
                    </div>
                    {form.formState.errors.email && (
                      <p className="text-xs text-rose-600">
                        {form.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone">Phone (Optional)</Label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="phone"
                        type="tel"
                        placeholder="+92 300 0000000"
                        className="pl-9"
                        {...form.register("phone")}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Clinic Branch</Label>
                      <Select
                        value={form.watch("branchId")}
                        onValueChange={(val) =>
                          form.setValue("branchId", val, { shouldValidate: true })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select branch" />
                        </SelectTrigger>
                        <SelectContent>
                          {branches.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {form.formState.errors.branchId && (
                        <p className="text-xs text-rose-600">
                          {form.formState.errors.branchId.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label>Role</Label>
                      <Select
                        value={form.watch("roleCode")}
                        onValueChange={(val) =>
                          form.setValue(
                            "roleCode",
                            val as SignupFormValues["roleCode"],
                            { shouldValidate: true }
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select role" />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLE_OPTIONS.map((r) => (
                            <SelectItem key={r.code} value={r.code}>
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                        className="pl-9 pr-9"
                        {...form.register("password")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {form.formState.errors.password && (
                      <p className="text-xs text-rose-600">
                        {form.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">Confirm Password</Label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        className="pl-9"
                        {...form.register("confirmPassword")}
                      />
                    </div>
                    {form.formState.errors.confirmPassword && (
                      <p className="text-xs text-rose-600">
                        {form.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-10"
                    disabled={form.formState.isSubmitting || branches.length === 0}
                  >
                    {form.formState.isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Creating account...
                      </>
                    ) : (
                      "Create Staff Account"
                    )}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <p className="text-center text-sm text-[#57534A]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-[#9B7C44] hover:text-[#7C6130] hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
