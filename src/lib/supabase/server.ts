import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }

  return { url, publishableKey };
}

/**
 * Cookie-aware Supabase client for Server Components, Route Handlers, and Server Actions.
 */
export async function createSupabaseServerClient() {
  const { url, publishableKey } = getSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where setting cookies is a no-op
        }
      },
    },
  });
}

function createDevPreviewQuery(table: string) {
  let isSingle = false;

  const getResult = () => {
    if (isSingle) {
      if (table === "organizations") {
        return {
          data: {
            id: "dev-org-davinci",
            name: "DaVinci Dental Clinics",
            slug: "davinci-dental",
            email: "info@davincidental.pk",
            phone: "+92-42-35710000",
            currency: "PKR",
            timezone: "Asia/Karachi",
            tooth_numbering_system: "FDI",
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          error: null,
        };
      }
      return { data: null, error: null };
    }
    return { data: [], count: 0, error: null };
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proxy: any = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: (val: unknown) => void) => resolve(getResult());
        }
        if (prop === "single" || prop === "maybeSingle") {
          return () => {
            isSingle = true;
            return proxy;
          };
        }
        return () => proxy;
      },
    }
  );

  return proxy;
}

function createDevPreviewClient(): ReturnType<typeof createClient> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Proxy({} as any, {
    get(_target, prop) {
      if (prop === "from") {
        return (table: string) => createDevPreviewQuery(table);
      }
      if (prop === "rpc") {
        return async () => ({ data: null, error: null });
      }
      if (prop === "storage") {
        return {
          from: () => ({
            createSignedUrl: async () => ({ data: null, error: null }),
            upload: async () => ({ data: null, error: null }),
            remove: async () => ({ data: null, error: null }),
          }),
        };
      }
      return () => createDevPreviewQuery("unknown");
    },
  });
}

/**
 * Privileged server-only Supabase client (bypasses RLS).
 * Never expose or import this in Client Components.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    if (process.env.NODE_ENV === "development") {
      return createDevPreviewClient();
    }
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
