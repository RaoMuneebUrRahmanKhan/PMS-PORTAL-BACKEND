"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Lock,
  Mail,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid clinic email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    void el.play().catch(() => {});
  }, []);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      const result = await signIn("credentials", {
        email: values.email.trim().toLowerCase(),
        password: values.password,
        redirect: false,
      });

      if (!result || result.error) {
        setServerError(
          "Invalid email or password, or your staff account is inactive. Please check your credentials."
        );
        return;
      }

      router.push(callbackUrl);
      router.refresh();
    } catch {
      setServerError("Unable to reach authentication service. Please try again.");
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
            Precision Dental Care Across Every Branch.
          </h1>
          <p className="text-[#FAF8F4]/80 text-sm leading-relaxed max-w-md">
            Surgical & restorative practice operations for Gulberg HQ, DHA Phase 6,
            and Islamabad.
          </p>
        </div>

        <div className="relative z-10 text-xs text-[#FAF8F4]/65 flex items-center justify-between border-t border-[#C9A96E]/20 pt-5 dv-reveal-delay-2">
          <span>DaVinci Dental Clinics · Staff Portal</span>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-[#FAF8F4] dv-reveal">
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
              Sign in to your clinic workspace
            </h2>
            <p className="text-sm text-[#57534A]">
              Enter your DaVinci staff credentials to access your assigned branch.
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
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Work Email</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@davincidental.pk"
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

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <Link
                      href="/forgot-password"
                      className="text-xs font-medium text-[#9B7C44] hover:text-[#7C6130] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••••••"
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

                <Button
                  type="submit"
                  className="w-full h-10"
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    "Sign in"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="text-center text-sm text-[#57534A]">
            New staff member?{" "}
            <Link
              href="/signup"
              className="font-medium text-[#9B7C44] hover:text-[#7C6130] hover:underline"
            >
              Request an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
