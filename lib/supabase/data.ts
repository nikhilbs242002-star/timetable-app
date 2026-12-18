
import { createClient } from "./client";
import type { TimetableEntry, WorkItem } from "@/src/types.ts/types";

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

async function getCurrentUserId(supabase: ReturnType<typeof createClient>) {
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new Error("You must be logged in to access your data.");
  }

  return data.user.id;
}

function dayToNumber(day: string): number {
  const index = DAYS.indexOf(day as (typeof DAYS)[number]);

  if (index === -1) {
    throw new Error(`Invalid timetable day: ${day}`);
  }

  return index + 1;
}

function numberToDay(day: number): string {
  if (day < 1 || day > 7) {
    throw new Error(`Invalid database day number: ${day}`);
  }

  return DAYS[day - 1];
}

function normalizeTime(value: string): string {
  return value.slice(0, 5);
}

// ------------------------------
// TIMETABLE ENTRIES
// ------------------------------

export async function loadTimetableEntries(): Promise<TimetableEntry[]> {
  const supabase = createClient();
  const userId = await getCurrentUserId(supabase);

  const { data, error } = await supabase
    .from("timetable_entries")
    .select("*")
    .eq("user_id", userId)
    .eq("is_deleted", false)
    .order("day_of_week")
    .order("start_time");

  if (error) {
    throw new Error(`Could not load timetable: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.legacy_id ?? row.id,
    day: numberToDay(row.day_of_week),
    start: normalizeTime(row.start_time),
    end: normalizeTime(row.end_time),
    subject: row.subject,
    room: row.room,
    teacher: row.teacher,
    isCancelled: row.is_cancelled,
    cancelledAt: row.cancelled_at ?? undefined,
  }));
}

export async function saveTimetableEntries(
  entries: TimetableEntry[],
): Promise<void> {
  const supabase = createClient();
  const userId = await getCurrentUserId(supabase);

  const { data: existing, error: fetchError } = await supabase
    .from("timetable_entries")
    .select("id, legacy_id")
    .eq("user_id", userId)
    .eq("is_deleted", false);

  if (fetchError) {
    throw new Error(`Could not check timetable records: ${fetchError.message}`);
  }

  const existingByLegacyId = new Map(
    (existing ?? []).map((row) => [row.legacy_id, row.id]),
  );

  const rows = entries.map((entry) => ({
    user_id: userId,
    legacy_id: entry.id,
    day_of_week: dayToNumber(entry.day),
    start_time: entry.start,
    end_time: entry.end,
    subject: entry.subject,
    room: entry.room,
    teacher: entry.teacher,
    is_cancelled: entry.isCancelled,
    cancelled_at: entry.cancelledAt ?? null,
    is_deleted: false,
    deleted_at: null,
    updated_at: new Date().toISOString(),
  }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from("timetable_entries")
      .upsert(
        rows.map((row) => ({
          ...row,
          ...(existingByLegacyId.has(row.legacy_id)
            ? { id: existingByLegacyId.get(row.legacy_id) }
            : {}),
        })),
        { onConflict: "id" },
      );

    if (error) {
      throw new Error(`Could not save timetable: ${error.message}`);
    }
  }

  const currentIds = new Set(entries.map((entry) => entry.id));

  const removed = (existing ?? []).filter(
    (row) => row.legacy_id && !currentIds.has(row.legacy_id),
  );

  if (removed.length > 0) {
    const { error } = await supabase
      .from("timetable_entries")
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .in("id", removed.map((row) => row.id));

    if (error) {
      throw new Error(`Could not remove timetable records: ${error.message}`);
    }
  }
}

// ------------------------------
// TASKS / WORK ITEMS
// ------------------------------

export async function loadWorkItems(): Promise<WorkItem[]> {
  const supabase = createClient();
  const userId = await getCurrentUserId(supabase);

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId)
    .eq("is_deleted", false)
    .order("created_at");

  if (error) {
    throw new Error(`Could not load tasks: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.legacy_id ?? row.id,
    title: row.title,
    type: row.work_type,
    estimatedMinutes: row.estimated_minutes,
    minutesSpent: row.minutes_spent,
    deadline: row.deadline,
    priority: row.priority,
    assignedSlotId: row.legacy_assigned_slot_id,
    scheduledStart: row.legacy_scheduled_start,
    scheduledEnd: row.legacy_scheduled_end,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export async function saveWorkItems(
  items: WorkItem[],
): Promise<void> {
  const supabase = createClient();
  const userId = await getCurrentUserId(supabase);

  const { data: existing, error: fetchError } = await supabase
    .from("tasks")
    .select("id, legacy_id")
    .eq("user_id", userId)
    .eq("is_deleted", false);

  if (fetchError) {
    throw new Error(`Could not check existing tasks: ${fetchError.message}`);
  }

  const existingByLegacyId = new Map(
    (existing ?? []).map((row) => [row.legacy_id, row.id]),
  );

  const rows = items.map((item) => ({
    user_id: userId,
    legacy_id: item.id,
    title: item.title,
    work_type: item.type,
    estimated_minutes: item.estimatedMinutes,
    minutes_spent: item.minutesSpent,
    deadline: item.deadline,
    priority: item.priority,
    legacy_assigned_slot_id: item.assignedSlotId,
    legacy_scheduled_start: item.scheduledStart,
    legacy_scheduled_end: item.scheduledEnd,
    status: item.status,
    is_deleted: false,
    deleted_at: null,
    updated_at: new Date().toISOString(),
  }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from("tasks")
      .upsert(
        rows.map((row) => ({
          ...row,
          ...(existingByLegacyId.has(row.legacy_id)
            ? { id: existingByLegacyId.get(row.legacy_id) }
            : {}),
        })),
        { onConflict: "id" },
      );

    if (error) {
      throw new Error(`Could not save tasks: ${error.message}`);
    }
  }

  const currentIds = new Set(items.map((item) => item.id));

  const removed = (existing ?? []).filter(
    (row) => row.legacy_id && !currentIds.has(row.legacy_id),
  );

  if (removed.length > 0) {
    const { error } = await supabase
      .from("tasks")
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .in("id", removed.map((row) => row.id));

    if (error) {
      throw new Error(`Could not remove tasks: ${error.message}`);
    }
  }
}
