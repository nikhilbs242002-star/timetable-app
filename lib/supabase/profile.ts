import { createClient } from "./client";

export interface AccountProfile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
}

export interface AccountSettings {
  day_start: string;
  day_end: string;
  timezone: string;
  preferences: Record<string, unknown>;
}

export async function loadAccountProfile() {
  const supabase = createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) throw new Error("No authenticated user found.");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) throw profileError;

  const { data: settings, error: settingsError } = await supabase
    .from("user_settings")
    .select("day_start, day_end, timezone, preferences")
    .eq("user_id", user.id)
    .maybeSingle();

  if (settingsError) throw settingsError;

  return { user, profile, settings };
}

export async function saveAccountName(name: string) {
  const supabase = createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    return { error: userError };
  }

  if (!user) {
    return { error: new Error("User not authenticated.") };
  }

  const { error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        full_name: name,
      },
      { onConflict: "id" }
    );

  return { error };
}