import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { SignupForm } from "@/modules/auth/components/signup-form";

export const metadata = {
  title: "Staff Sign Up",
};

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect("/dashboard");
  }

  const supabase = createSupabaseAdminClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, code, name, city")
    .eq("is_active", true)
    .order("is_headquarters", { ascending: false })
    .order("name", { ascending: true });

  return <SignupForm branches={branches ?? []} />;
}
