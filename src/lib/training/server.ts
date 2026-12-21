import { createClient } from "@/lib/supabase/server";

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export function serverError(err: unknown, label: string) {
  console.error(`${label}:`, err);
  const message = err instanceof Error ? err.message : "Something went wrong";
  return Response.json({ error: message }, { status: 500 });
}
