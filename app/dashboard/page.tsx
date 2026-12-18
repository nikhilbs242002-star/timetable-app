"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { loadAccountProfile, saveAccountName } from "../../lib/supabase/profile";
import type {
  TimetableEntry,
  WorkItem,
  WorkType,
  PersonalBlock,
  UserProfile,
  FreeSlot,
  LegacyBucketTask,
} from "@/src/types.ts/types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DEFAULT_PERSONAL_BLOCKS: PersonalBlock[] = [
  { id: "lunch", label: "Lunch", days: [...DAYS], start: "12:00", end: "13:30", isProtected: true },
  { id: "dinner", label: "Dinner", days: [...DAYS], start: "19:00", end: "20:30", isProtected: true },
  { id: "sleep", label: "Sleep", days: [...DAYS], start: "23:00", end: "07:00", isProtected: true },
  { id: "leisure", label: "Leisure", days: ["Saturday", "Sunday"], start: "14:00", end: "17:00", isProtected: false },
];

const WORK_TYPE_LABELS: Record<WorkType, string> = {
  ambition: "Ambition",
  course: "Course",
  project: "Project",
  research: "Research",
  assignment: "Assignment",
  ongoing: "Ongoing Work",
};

const PRIORITY_SCORE: Record<WorkItem["priority"], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function getGreeting(name: string) {
  const h = new Date().getHours();
  const time = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  return `Good ${time}, ${name}`;
}

function subjectColorClass(subject: string): string {
  const colors = [
    "subject-accent-0",
    "subject-accent-1",
    "subject-accent-2",
    "subject-accent-3",
    "subject-accent-4",
    "subject-accent-5",
    "subject-accent-6",
    "subject-accent-7",
  ];
  let hash = 0;
  for (let i = 0; i < subject.length; i++) hash = subject.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

function formatDuration(minutes: number): string {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${minutes}m`;
}

function toMin(t: string) {
  return parseInt(t.split(":")[0]) * 60 + parseInt(t.split(":")[1]);
}

function toTime(m: number) {
  return `${Math.floor(m / 60).toString().padStart(2, "0")}:${(m % 60).toString().padStart(2, "0")}`;
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const diff = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return diff;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function migrateLegacyData(): { entries: TimetableEntry[]; workItems: WorkItem[] } {
  const rawEntries = localStorage.getItem("tf_entries");
  const rawTasks = localStorage.getItem("tf_tasks");

  let entries: TimetableEntry[] = [];
  if (rawEntries) {
    try {
      const parsed = JSON.parse(rawEntries);
      entries = parsed.map((e: any) => ({
        id: e.id || generateId(),
        day: e.day,
        start: e.start,
        end: e.end,
        subject: e.subject,
        room: e.room ?? null,
        teacher: e.teacher ?? null,
        isCancelled: e.isCancelled ?? false,
        cancelledAt: e.cancelledAt,
      }));
    } catch {
      entries = [];
    }
  }

  let workItems: WorkItem[] = [];
  if (rawTasks) {
    try {
      const parsed = JSON.parse(rawTasks);
      if (parsed.length > 0 && "type" in parsed[0]) {
        // Already migrated
        workItems = parsed;
      } else {
        // Migrate legacy BucketTask
        workItems = (parsed as LegacyBucketTask[]).map((t) => ({
          id: t.id || generateId(),
          title: t.title,
          type: "ongoing" as WorkType,
          estimatedMinutes: t.estimatedMinutes,
          minutesSpent: 0,
          deadline: null,
          priority: t.priority === "high" ? "high" : t.priority === "medium" ? "medium" : "low",
          assignedSlotId: t.assignedSlotId,
          scheduledStart: null,
          scheduledEnd: null,
          status: t.completed ? "completed" : "pending",
          createdAt: new Date().toISOString(),
        }));
      }
    } catch {
      workItems = [];
    }
  }

  return { entries, workItems };
}

// --- Icon components ---
function IconBook({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}
function IconClock({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}
function IconCheck({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function IconList({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </svg>
  );
}
function IconUpload({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}
function IconLogOut({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
function IconPlus({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}
function IconCalendar({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}
function IconSettings({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 1 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
function IconX({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
function IconSparkles({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" />
      <path d="M5 17l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
      <path d="M19 17l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
    </svg>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const notified = useRef<Set<string>>(new Set());

  // --- State ---
  const [name, setName] = useState("");
  const [accountLoading, setAccountLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardName, setOnboardName] = useState("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [profile, setProfile] = useState<UserProfile>({
    name: "",
    dayStart: "08:00",
    dayEnd: "22:00",
    personalBlocks: DEFAULT_PERSONAL_BLOCKS,
  });
  const [uploading, setUploading] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);

  // Cancellation recommendation state
  const [cancelledSlot, setCancelledSlot] = useState<FreeSlot | null>(null);
  const [cancelRecommendation, setCancelRecommendation] = useState<WorkItem | null>(null);

  // Add work form state
  const [workTitle, setWorkTitle] = useState("");
  const [workType, setWorkType] = useState<WorkType>("ongoing");
  const [workMins, setWorkMins] = useState(30);
  const [workPriority, setWorkPriority] = useState<WorkItem["priority"]>("medium");
  const [workDeadline, setWorkDeadline] = useState("");
  const [workSlot, setWorkSlot] = useState<string>("auto");

  // --- Load account data from Supabase ---
      // --- Load account data from Supabase ---
  useEffect(() => {
    let isMounted = true;

    async function loadAccountData() {
      try {
        const { user, profile: accountProfile, settings } =
          await loadAccountProfile();

        if (!isMounted) return;

        const displayName =
          accountProfile?.full_name ||
          user.user_metadata?.full_name ||
          user.email?.split("@")[0] ||
          "";

        const preferences =
          settings?.preferences &&
          typeof settings.preferences === "object"
            ? settings.preferences
            : {};

        setName(displayName);
        setOnboardName(displayName);

        setProfile((previous) => ({
          ...previous,
          name: displayName,
          dayStart: settings?.day_start || previous.dayStart,
          dayEnd: settings?.day_end || previous.dayEnd,
        }));

        setEntries([]);
        setWorkItems([]);

        setShowOnboarding(
          preferences.onboarding_completed !== true
        );
      } catch (error) {
        console.error("Could not load account:", error);

        if (isMounted) {
          setShowOnboarding(true);
        }
      } finally {
        if (isMounted) {
          setAccountLoading(false);
        }
      }
    }

    loadAccountData();

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Helpers ---
  const activeEntries = useMemo(
    () => entries.filter((e) => !e.isCancelled),
    [entries]
  );

  const dayStartMin = useMemo(() => toMin(profile.dayStart), [profile.dayStart]);
  const dayEndMin = useMemo(() => toMin(profile.dayEnd), [profile.dayEnd]);

  const getFreeSlots = useCallback((): FreeSlot[] => {
    const slots: FreeSlot[] = [];

    for (const day of DAYS) {
      const dayEntries = activeEntries
        .filter((e) => e.day === day)
        .sort((a, b) => a.start.localeCompare(b.start));

      const dayBlocks = profile.personalBlocks
        .filter((b) => b.days.includes(day) && b.isProtected)
        .sort((a, b) => a.start.localeCompare(b.start));

      // Build merged occupied intervals: academic + protected personal
      const occupied: { start: number; end: number; source: "academic" | "personal"; entryId?: string }[] = [];

      for (const e of dayEntries) {
        occupied.push({ start: toMin(e.start), end: toMin(e.end), source: "academic", entryId: e.id });
      }
      for (const b of dayBlocks) {
        const bs = toMin(b.start);
        const be = toMin(b.end);
        if (bs < be) {
          occupied.push({ start: bs, end: be, source: "personal" });
        } else {
          // Wraps midnight, split into two
          occupied.push({ start: bs, end: 24 * 60, source: "personal" });
          occupied.push({ start: 0, end: be, source: "personal" });
        }
      }

      occupied.sort((a, b) => a.start - b.start);

      // Merge overlapping occupied intervals
      const merged: { start: number; end: number }[] = [];
      for (const o of occupied) {
        const last = merged[merged.length - 1];
        if (last && o.start <= last.end) {
          if (o.end > last.end) last.end = o.end;
        } else {
          merged.push({ start: o.start, end: o.end });
        }
      }

      // Find gaps within productive day bounds
      let cursor = dayStartMin;
      for (const m of merged) {
        if (m.start > cursor) {
          const gapStart = Math.max(cursor, dayStartMin);
          const gapEnd = Math.min(m.start, dayEndMin);
          if (gapEnd > gapStart) {
            slots.push({
              id: `${day}-${gapStart}`,
              day,
              start: toTime(gapStart),
              end: toTime(gapEnd),
              duration: gapEnd - gapStart,
              source: "gap",
            });
          }
        }
        cursor = Math.max(cursor, m.end);
      }
      if (cursor < dayEndMin) {
        slots.push({
          id: `${day}-${cursor}`,
          day,
          start: toTime(cursor),
          end: toTime(dayEndMin),
          duration: dayEndMin - cursor,
          source: "gap",
        });
      }
    }

    // Also add cancelled-class slots as productive free time
    for (const e of entries.filter((e) => e.isCancelled)) {
      const s = toMin(e.start);
      const en = toMin(e.end);
      slots.push({
        id: `${e.day}-${s}-cancelled`,
        day: e.day,
        start: e.start,
        end: e.end,
        duration: en - s,
        source: "cancelled",
        originalEventId: e.id,
      });
    }

    return slots.sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  }, [activeEntries, profile.personalBlocks, profile.dayStart, profile.dayEnd, entries, dayStartMin, dayEndMin]);

  const freeSlots = getFreeSlots();

  const slotsByDay = useMemo(() => {
    return DAYS.map((day) => ({
      day,
      slots: freeSlots.filter((s) => s.day === day),
    })).filter((g) => g.slots.length > 0);
  }, [freeSlots]);

  // --- Scheduling ---
  function remainingMinutes(w: WorkItem): number {
    return Math.max(0, w.estimatedMinutes - w.minutesSpent);
  }

  function scheduleScore(work: WorkItem, slotDuration: number): number {
    const rem = remainingMinutes(work);
    const fit = rem <= slotDuration ? 1 : 0;
    const du = daysUntil(work.deadline);
    const deadlineUrgency = du !== null ? Math.max(0, 14 - du) : 0; // 0-14 scale
    const priorityWeight = { critical: 100, high: 50, medium: 20, low: 5 }[work.priority];
    return fit * 1000 + deadlineUrgency * 10 + priorityWeight;
  }

  function getPackedSlot(slot: FreeSlot) {
    const slotWork = workItems
      .filter((w) => w.assignedSlotId === slot.id && w.status !== "completed" && w.status !== "archived")
      .sort((a, b) => scheduleScore(b, slot.duration) - scheduleScore(a, slot.duration));

    let cursor = toMin(slot.start);
    const packed: { work: WorkItem; start: string; end: string }[] = [];
    let totalUsed = 0;

    for (const w of slotWork) {
      const rem = remainingMinutes(w);
      if (totalUsed + rem <= slot.duration) {
        const ws = cursor;
        const we = cursor + rem;
        packed.push({ work: w, start: toTime(ws), end: toTime(we) });
        cursor = we;
        totalUsed += rem;
      }
    }
    return { packed, used: totalUsed, remaining: slot.duration - totalUsed };
  }

  function bestSlotForWork(work: WorkItem, slots: FreeSlot[]): FreeSlot | null {
    const rem = remainingMinutes(work);
    let best: FreeSlot | null = null;
    let bestScore = -Infinity;
    for (const slot of slots) {
      const { remaining } = getPackedSlot(slot);
      if (remaining < rem) continue;
      const score = scheduleScore(work, slot.duration) + (slot.duration - rem); // prefer tighter fit
      if (score > bestScore) {
        bestScore = score;
        best = slot;
      }
    }
    return best;
  }

  function recommendWorkForSlot(slot: FreeSlot): WorkItem | null {
    const pending = workItems.filter(
      (w) => w.status !== "completed" && w.status !== "archived" && w.assignedSlotId !== slot.id
    );
    let best: WorkItem | null = null;
    let bestScore = -Infinity;
    for (const w of pending) {
      const rem = remainingMinutes(w);
      if (rem > slot.duration) continue;
      const score = scheduleScore(w, slot.duration);
      if (score > bestScore) {
        bestScore = score;
        best = w;
      }
    }
    return best;
  }

  
  
  // --- Actions ---

  // Upload and extract timetable using the Gemini API
  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not extract timetable.");
      }

      if (!Array.isArray(result.timetable)) {
        throw new Error("The API returned an invalid timetable.");
      }

      const validDays = new Set(DAYS);

      const extractedEntries: TimetableEntry[] = result.timetable
        .filter(
          (item: {
            day?: string;
            start?: string;
            end?: string;
            subject?: string;
          }) =>
            item &&
            validDays.has(item.day || "") &&
            /^\d{2}:\d{2}$/.test(item.start || "") &&
            /^\d{2}:\d{2}$/.test(item.end || "") &&
            typeof item.subject === "string" &&
            item.subject.trim().length > 0
        )
        .map(
          (item: {
            day: string;
            start: string;
            end: string;
            subject: string;
            room?: string | null;
            teacher?: string | null;
          }) => ({
            id: generateId(),
            day: item.day,
            start: item.start,
            end: item.end,
            subject: item.subject.trim(),
            room: item.room ?? null,
            teacher: item.teacher ?? null,
            isCancelled: false,
          })
        );

      if (extractedEntries.length === 0) {
        throw new Error("No valid timetable entries were detected.");
      }

      setEntries((previous) => [
        ...previous,
        ...extractedEntries,
      ]);

      alert(
        `Successfully extracted ${extractedEntries.length} timetable entries!`
      );
    } catch (error) {
      console.error("Timetable upload failed:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Something went wrong while uploading."
      );
    } finally {
      setUploading(false);

      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  }
  const completeOnboarding = async () => {
  const trimmedName = onboardName.trim();

  if (!trimmedName) {
    alert("Please enter your name.");
    return;
  }

  try {
    const supabase = createClient();

    const { error: profileError } = await saveAccountName(trimmedName);

    if (profileError) {
      throw profileError;
    }

    const { data: authData } = await supabase.auth.getUser();

    if (!authData.user) {
      throw new Error("User not authenticated.");
    }

    const { data: settings, error: fetchError } = await supabase
      .from("user_settings")
      .select("preferences")
      .eq("user_id", authData.user.id)
      .single();

    if (fetchError) {
      throw fetchError;
    }

    const { error: updateError } = await supabase
      .from("user_settings")
      .update({
        preferences: {
          ...(settings?.preferences ?? {}),
          onboarding_completed: true,
        },
      })
      .eq("user_id", authData.user.id);

    if (updateError) {
      throw updateError;
    }

    setName(trimmedName);
    setShowOnboarding(false);
  } catch (error) {
    console.error("Onboarding error:", error);
    alert("Could not save your details. Please try again.");
  }
};

  // Sign out the current user
  async function logout() {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      router.push("/login");
      router.refresh();
    } catch (error) {
      console.error("Sign out failed:", error);
      alert("Could not sign out. Please try again.");
    }
  }

  // Mark a class as cancelled and open its free slot
  function markClassCancelled(id: string) {
    const entry = entries.find((item) => item.id === id);

    if (!entry || entry.isCancelled) return;

    const start = toMin(entry.start);
    const end = toMin(entry.end);

    const slot: FreeSlot = {
      id: `${entry.day}-${start}-cancelled`,
      day: entry.day,
      start: entry.start,
      end: entry.end,
      duration: end - start,
      source: "cancelled",
      originalEventId: entry.id,
    };

    const updatedEntry = {
      ...entry,
      isCancelled: true,
      cancelledAt: new Date().toISOString(),
    };

    setEntries((previous) =>
      previous.map((item) =>
        item.id === id ? updatedEntry : item
      )
    );

    setCancelledSlot(slot);
    setCancelRecommendation(recommendWorkForSlot(slot));
  }

  // Restore a previously cancelled class
  function restoreClass(id: string) {
    setEntries((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              ...item,
              isCancelled: false,
              cancelledAt: undefined,
            }
          : item
      )
    );

    if (cancelledSlot?.originalEventId === id) {
      setCancelledSlot(null);
      setCancelRecommendation(null);
    }
  }

  // Accept the suggested work for a cancelled class slot
  function acceptRecommendation() {
    if (!cancelledSlot || !cancelRecommendation) return;

    const slot = cancelledSlot;
    const work = cancelRecommendation;

    const { used } = getPackedSlot(slot);
    const scheduledStart = toTime(toMin(slot.start) + used);
    const scheduledEnd = toTime(
      toMin(scheduledStart) + remainingMinutes(work)
    );

    setWorkItems((previous) =>
      previous.map((item) =>
        item.id === work.id
          ? {
              ...item,
              assignedSlotId: slot.id,
              scheduledStart,
              scheduledEnd,
            }
          : item
      )
    );

    setCancelledSlot(null);
    setCancelRecommendation(null);
  }

  // Suggest a different work item for the cancelled slot
  function chooseAnotherForCancelled(slot: FreeSlot) {
    const candidates = workItems
      .filter(
        (item) =>
          item.id !== cancelRecommendation?.id &&
          item.status !== "completed" &&
          item.status !== "archived" &&
          item.assignedSlotId !== slot.id &&
          remainingMinutes(item) <= slot.duration
      )
      .sort(
        (a, b) =>
          scheduleScore(b, slot.duration) -
          scheduleScore(a, slot.duration)
      );

    setCancelRecommendation(candidates[0] ?? null);
  }

  // Dismiss the cancelled-class recommendation
  function dismissRecommendation() {
    setCancelledSlot(null);
    setCancelRecommendation(null);
  }

  // Toggle a work item's completion status
  function toggleWorkStatus(id: string) {
    setWorkItems((previous) =>
      previous.map((item) => {
        if (item.id !== id) return item;

        return {
          ...item,
          status:
            item.status === "completed"
              ? "pending"
              : "completed",
        };
      })
    );
  }

  // Add a new work item and optionally schedule it
  function addWork(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const title = workTitle.trim();
    const duration = Math.max(5, Math.min(480, workMins));

    if (!title) return;

    const newWork: WorkItem = {
      id: generateId(),
      title,
      type: workType,
      estimatedMinutes: duration,
      minutesSpent: 0,
      deadline: workDeadline || null,
      priority: workPriority,
      assignedSlotId: null,
      scheduledStart: null,
      scheduledEnd: null,
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    let assignedWork = newWork;

    if (workSlot !== "auto") {
      const selectedSlot = freeSlots.find(
        (slot) => slot.id === workSlot
      );

      if (selectedSlot) {
        const { used, remaining } = getPackedSlot(selectedSlot);

        if (remaining >= duration) {
          const scheduledStart = toTime(
            toMin(selectedSlot.start) + used
          );

          const scheduledEnd = toTime(
            toMin(scheduledStart) + duration
          );

          assignedWork = {
            ...newWork,
            assignedSlotId: selectedSlot.id,
            scheduledStart,
            scheduledEnd,
          };
        } else {
          alert("There isn't enough free time in that slot.");
          return;
        }
      }
    } else {
      const bestSlot = bestSlotForWork(newWork, freeSlots);

      if (bestSlot) {
        const { used } = getPackedSlot(bestSlot);

        const scheduledStart = toTime(
          toMin(bestSlot.start) + used
        );

        const scheduledEnd = toTime(
          toMin(scheduledStart) + duration
        );

        assignedWork = {
          ...newWork,
          assignedSlotId: bestSlot.id,
          scheduledStart,
          scheduledEnd,
        };
      }
    }

    setWorkItems((previous) => [...previous, assignedWork]);

    setWorkTitle("");
    setWorkType("ongoing");
    setWorkMins(30);
    setWorkPriority("medium");
    setWorkDeadline("");
    setWorkSlot("auto");
  }

  // Remove a work item from its assigned slot
  function unassignWork(id: string) {
    setWorkItems((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              ...item,
              assignedSlotId: null,
              scheduledStart: null,
              scheduledEnd: null,
            }
          : item
      )
    );
  }


  // --- Notifications ---
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
    const id = setInterval(() => {
      if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return;
      const now = new Date();
      const mins = now.getHours() * 60 + now.getMinutes();
      const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getDay()];
      const today = activeEntries.filter((e) => e.day === day).sort((a, b) => a.start.localeCompare(b.start));
      for (const e of today) {
        const s = toMin(e.start);
        const diff = s - mins;
        const key = `${e.id}`;
        if (diff === 15 && !notified.current.has(key + "15")) {
          new Notification("Class in 15 min", { body: `${e.subject} · ${e.room || ""}` });
          notified.current.add(key + "15");
        }
        if (diff === 5 && !notified.current.has(key + "5")) {
          new Notification("Class in 5 min", { body: `${e.subject} · ${e.room || ""}` });
          notified.current.add(key + "5");
        }
      }
    }, 30000);
    return () => clearInterval(id);
  }, [activeEntries]);

  // --- Derived ---
  const unassignedWork = workItems.filter(
    (w) => !w.assignedSlotId && w.status !== "completed" && w.status !== "archived"
  );
  const sortedUnassigned = [...unassignedWork].sort(
    (a, b) => PRIORITY_SCORE[a.priority] - PRIORITY_SCORE[b.priority]
  );

  const totalClasses = activeEntries.length;
  const totalFreeMinutes = freeSlots.reduce((s, slot) => s + slot.duration, 0);
  const activeWorkCount = workItems.filter((w) => w.status !== "completed" && w.status !== "archived").length;
  const completedWorkCount = workItems.filter((w) => w.status === "completed").length;

  const todayName = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  // --- ACCOUNT LOADING ---
  if (accountLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center study-bg">
        <p className="text-sm text-stone-500">Loading your Productivo workspace...</p>
      </div>
    );
  }

  // --- ONBOARDING ---
  if (showOnboarding) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 study-bg animate-fade-in">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8 animate-fade-in-up">
            <div className="w-14 h-14 rounded-2xl bg-stone-800 flex items-center justify-center mx-auto mb-5 shadow-lg">
              <IconBook className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">Welcome to Productivo</h1>
            <p className="text-sm text-stone-500 mt-2 leading-relaxed">
              Your personal productivity planner. Upload your timetable and organize your ambitions, projects, and work.
            </p>
          </div>
          <form onSubmit={completeOnboarding} className="space-y-4 animate-fade-in-up" style={{ animationDelay: "0.1s" }}>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1.5">What should we call you?</label>
              <input
                type="text"
                placeholder="Your name"
                value={onboardName}
                onChange={(e) => setOnboardName(e.target.value)}
                className="w-full border border-stone-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-100 bg-white transition-all"
                autoFocus
                required
              />
            </div>
            <button
              type="submit"
              className="w-full bg-stone-900 text-white text-sm font-medium rounded-xl py-3 hover:bg-stone-800 active:scale-[0.98] transition-all"
            >
              Get started
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- MAIN DASHBOARD ---
  return (
    <div className="space-y-8 animate-fade-in">
      {/* -- Hero / Greeting -- */}
      <section className="relative overflow-hidden rounded-2xl bg-white border border-stone-200/70 shadow-[var(--ns-shadow)] p-6 sm:p-8">
        <div className="absolute top-0 right-0 w-64 h-64 opacity-[0.03] pointer-events-none">
          <svg viewBox="0 0 200 200" fill="currentColor" className="text-stone-900 w-full h-full">
            <path d="M40 100 Q60 80 80 100 Q100 80 120 100 Q140 80 160 100 L160 60 Q140 40 120 60 Q100 40 80 60 Q60 40 40 60 Z" />
            <rect x="35" y="130" width="30" height="25" rx="3" />
            <circle cx="170" cy="40" r="8" />
          </svg>
        </div>
        <div className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div>
            <p className="text-xs font-medium text-stone-400 uppercase tracking-wider mb-1">{todayName}</p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-stone-900 tracking-tight">{getGreeting(name)}</h1>
            <p className="text-sm text-stone-500 mt-2 max-w-md leading-relaxed">
              Upload your timetable to unlock smart free-time scheduling and stay ahead of every deadline.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 bg-stone-900 text-white text-sm font-medium rounded-xl px-5 py-2.5 hover:bg-stone-800 active:scale-[0.98] disabled:opacity-50 transition-all shadow-sm"
            >
              <IconUpload className="w-4 h-4" />
              {uploading ? "Reading…" : "Upload timetable"}
            </button>
            <button
              onClick={() => setShowPreferences((v) => !v)}
              className="inline-flex items-center gap-1.5 text-sm text-stone-400 hover:text-stone-700 px-3 py-2.5 rounded-xl hover:bg-stone-100 transition-colors"
              title="Preferences"
            >
              <IconSettings className="w-4 h-4" />
            </button>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-sm text-stone-400 hover:text-stone-700 px-3 py-2.5 rounded-xl hover:bg-stone-100 transition-colors"
              title="Sign out"
            >
              <IconLogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </section>

      {/* -- Preferences Panel -- */}
      {showPreferences && (
        <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)] animate-fade-in">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <IconSettings className="w-4 h-4 text-stone-400" />
              <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">Preferences</h2>
            </div>
            <button onClick={() => setShowPreferences(false)} className="text-stone-400 hover:text-stone-700">
              <IconX className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Day starts</label>
              <input
                type="time"
                value={profile.dayStart}
                onChange={(e) => setProfile((p) => ({ ...p, dayStart: e.target.value }))}
                className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-stone-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Day ends</label>
              <input
                type="time"
                value={profile.dayEnd}
                onChange={(e) => setProfile((p) => ({ ...p, dayEnd: e.target.value }))}
                className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-stone-400"
              />
            </div>
          </div>
          <h3 className="text-xs font-semibold text-stone-600 mb-2">Personal Time Blocks</h3>
          <div className="space-y-2">
            {profile.personalBlocks.map((block) => (
              <div key={block.id} className="flex items-center gap-3 text-sm border border-stone-100 rounded-xl px-3 py-2">
                <span className="font-medium text-stone-700 w-24">{block.label}</span>
                <input
                  type="time"
                  value={block.start}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      personalBlocks: p.personalBlocks.map((b) =>
                        b.id === block.id ? { ...b, start: e.target.value } : b
                      ),
                    }))
                  }
                  className="border border-stone-200 rounded-lg px-2 py-1 text-xs"
                />
                <span className="text-stone-400">→</span>
                <input
                  type="time"
                  value={block.end}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      personalBlocks: p.personalBlocks.map((b) =>
                        b.id === block.id ? { ...b, end: e.target.value } : b
                      ),
                    }))
                  }
                  className="border border-stone-200 rounded-lg px-2 py-1 text-xs"
                />
                <label className="flex items-center gap-1.5 ml-auto text-xs text-stone-500">
                  <input
                    type="checkbox"
                    checked={block.isProtected}
                    onChange={(e) =>
                      setProfile((p) => ({
                        ...p,
                        personalBlocks: p.personalBlocks.map((b) =>
                          b.id === block.id ? { ...b, isProtected: e.target.checked } : b
                        ),
                      }))
                    }
                  />
                  Protected
                </label>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* -- Summary Cards -- */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <div className="card-hover rounded-2xl bg-white border border-stone-200/60 p-5 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
              <IconBook className="w-4 h-4 text-amber-600" />
            </div>
            <span className="text-xs font-medium text-stone-400">Classes</span>
          </div>
          <p className="text-2xl font-semibold text-stone-900">{totalClasses}</p>
          <p className="text-xs text-stone-400 mt-1">this week</p>
        </div>

        <div className="card-hover rounded-2xl bg-white border border-stone-200/60 p-5 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center">
              <IconClock className="w-4 h-4 text-emerald-600" />
            </div>
            <span className="text-xs font-medium text-stone-400">Free time</span>
          </div>
          <p className="text-2xl font-semibold text-stone-900">{formatDuration(totalFreeMinutes)}</p>
          <p className="text-xs text-stone-400 mt-1">across all days</p>
        </div>

        <div className="card-hover rounded-2xl bg-white border border-stone-200/60 p-5 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
              <IconList className="w-4 h-4 text-blue-600" />
            </div>
            <span className="text-xs font-medium text-stone-400">Pending work</span>
          </div>
          <p className="text-2xl font-semibold text-stone-900">{activeWorkCount}</p>
          <p className="text-xs text-stone-400 mt-1">items</p>
        </div>

        <div className="card-hover rounded-2xl bg-white border border-stone-200/60 p-5 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-lg bg-stone-100 flex items-center justify-center">
              <IconCheck className="w-4 h-4 text-stone-600" />
            </div>
            <span className="text-xs font-medium text-stone-400">Done</span>
          </div>
          <p className="text-2xl font-semibold text-stone-900">{completedWorkCount}</p>
          <p className="text-xs text-stone-400 mt-1">completed</p>
        </div>
      </section>

      {/* -- Cancelled Class Recommendation -- */}
      {cancelledSlot && (
        <section className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 sm:p-6 animate-fade-in">
          <div className="flex items-center gap-2 mb-3">
            <IconSparkles className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-emerald-800 tracking-tight uppercase">Free slot opened</h2>
            <span className="text-xs text-emerald-600 ml-auto">
              {cancelledSlot.day} {cancelledSlot.start}–{cancelledSlot.end} ({formatDuration(cancelledSlot.duration)})
            </span>
          </div>
          {cancelRecommendation ? (
            <div className="space-y-3">
              <p className="text-sm text-emerald-700">
                Suggested: <span className="font-semibold">{cancelRecommendation.title}</span> ({formatDuration(remainingMinutes(cancelRecommendation))})
              </p>
              <div className="flex gap-2">
                <button
                  onClick={acceptRecommendation}
                  className="bg-emerald-700 text-white text-xs font-medium rounded-lg px-4 py-2 hover:bg-emerald-800 transition-colors"
                >
                  Accept suggestion
                </button>
                <button
                  onClick={() => chooseAnotherForCancelled(cancelledSlot)}
                  className="bg-white text-emerald-700 border border-emerald-200 text-xs font-medium rounded-lg px-4 py-2 hover:bg-emerald-50 transition-colors"
                >
                  Suggest another
                </button>
                <button
                  onClick={dismissRecommendation}
                  className="text-emerald-600 text-xs font-medium rounded-lg px-4 py-2 hover:text-emerald-800 transition-colors"
                >
                  Leave free
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-emerald-700">No pending work fits this slot. Enjoy your free time!</p>
              <button
                onClick={dismissRecommendation}
                className="text-emerald-600 text-xs font-medium rounded-lg px-4 py-2 hover:text-emerald-800 transition-colors"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>
      )}

      {/* -- Timetable -- */}
      {entries.length > 0 && (
        <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-5">
            <IconCalendar className="w-4 h-4 text-stone-400" />
            <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">Timetable</h2>
            <span className="text-xs text-stone-400 ml-auto">{entries.length} classes</span>
          </div>

          <div className="space-y-6">
            {DAYS.map((day) => {
              const dayEntries = entries.filter((e) => e.day === day).sort((a, b) => a.start.localeCompare(b.start));
              if (dayEntries.length === 0) return null;
              return (
                <div key={day}>
                  <h3 className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">{day}</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dayEntries.map((e) => (
                      <div
                        key={e.id}
                        className={`relative rounded-xl border border-stone-100 bg-stone-50/50 p-4 transition-all ${
                          e.isCancelled ? "opacity-50" : "hover:bg-stone-50"
                        }`}
                      >
                        <div className={`absolute left-0 top-3 bottom-3 w-1 rounded-full ${subjectColorClass(e.subject)}`} />
                        <div className="pl-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-sm font-semibold text-stone-800 ${e.isCancelled ? "line-through" : ""}`}>
                              {e.subject}
                            </p>
                            <span className="text-[11px] font-medium text-stone-400 bg-white border border-stone-100 rounded-md px-1.5 py-0.5 shrink-0">
                              {e.start}–{e.end}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-1.5 text-xs text-stone-400">
                            {e.room && <span>{e.room}</span>}
                            {e.teacher && <span>{e.teacher}</span>}
                          </div>
                          {!e.isCancelled ? (
                            <button
                              onClick={() => markClassCancelled(e.id)}
                              className="mt-2 text-[11px] text-stone-400 hover:text-emerald-600 transition-colors"
                            >
                              Mark this slot as Free
                            </button>
                          ) : (
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-[11px] text-emerald-600 font-medium">Free</span>
                              <button
                                onClick={() => restoreClass(e.id)}
                                className="text-[11px] text-stone-400 hover:text-stone-600 transition-colors"
                              >
                                Restore class
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* -- Free Slots with Packed Work -- */}
      {slotsByDay.length > 0 && (
        <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-5">
            <IconClock className="w-4 h-4 text-stone-400" />
            <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">Productive Free Time</h2>
            <span className="text-xs text-stone-400 ml-auto">{formatDuration(totalFreeMinutes)} total</span>
          </div>

          <div className="space-y-6">
            {slotsByDay.map((group) => (
              <div key={group.day}>
                <h3 className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">{group.day}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {group.slots.map((slot) => {
                    const { packed, used, remaining } = getPackedSlot(slot);
                    const isCancelled = slot.source === "cancelled";
                    return (
                      <div
                        key={slot.id}
                        className={`rounded-xl border p-4 transition-all ${
                          isCancelled
                            ? "border-emerald-200 bg-emerald-50/40"
                            : "border-stone-100 bg-stone-50/50 hover:bg-stone-50"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-semibold text-stone-700">
                            {slot.start} – {slot.end}
                          </span>
                          <span className="text-[11px] font-medium text-stone-400 bg-white border border-stone-100 rounded-md px-1.5 py-0.5">
                            {formatDuration(slot.duration)}
                          </span>
                        </div>
                        {isCancelled && (
                          <p className="text-[11px] text-emerald-600 mb-2 font-medium">Cancelled class slot</p>
                        )}
                        <div className="space-y-1.5">
                          {packed.map((p) => (
                            <div
                              key={p.work.id}
                              className="flex items-center justify-between text-xs bg-white border border-stone-100 rounded-lg px-2.5 py-1.5"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <button
                                  onClick={() => toggleWorkStatus(p.work.id)}
                                  className="w-4 h-4 rounded border border-stone-300 flex items-center justify-center shrink-0 hover:border-stone-500"
                                >
                                  {p.work.status === "completed" && <IconCheck className="w-3 h-3 text-stone-500" />}
                                </button>
                                <span className="truncate text-stone-700 font-medium">{p.work.title}</span>
                              </div>
                              <span className="text-[11px] text-stone-400 shrink-0 ml-2">
                                {p.start}–{p.end}
                              </span>
                            </div>
                          ))}
                          {remaining > 0 && (
                            <p className="text-[11px] text-stone-400 pl-2">
                              {formatDuration(remaining)} remaining
                            </p>
                          )}
                          {packed.length === 0 && !isCancelled && (
                            <p className="text-xs text-stone-300 italic py-1">No work scheduled</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* -- Add Work -- */}
      <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)]">
        <div className="flex items-center gap-2 mb-5">
          <IconPlus className="w-4 h-4 text-stone-400" />
          <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">Add Work</h2>
        </div>
        <form onSubmit={addWork} className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              value={workTitle}
              onChange={(e) => setWorkTitle(e.target.value)}
              placeholder="What do you need to do?"
              className="flex-1 min-w-[180px] border border-stone-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-100 bg-white transition-all"
              required
            />
            <select
              value={workType}
              onChange={(e) => setWorkType(e.target.value as WorkType)}
              className="border border-stone-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-100 transition-all"
            >
              {Object.entries(WORK_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
            <div className="flex items-center gap-2 border border-stone-200 rounded-xl px-3 py-2.5 bg-white">
              <IconClock className="w-3.5 h-3.5 text-stone-400" />
              <input
                type="number"
                min={5}
                max={480}
                value={workMins}
                onChange={(e) => setWorkMins(+e.target.value)}
                className="w-14 text-sm bg-transparent focus:outline-none"
                title="Minutes"
              />
              <span className="text-xs text-stone-400">min</span>
            </div>
            <select
              value={workPriority}
              onChange={(e) => setWorkPriority(e.target.value as WorkItem["priority"])}
              className="border border-stone-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-100 transition-all"
            >
              <option value="critical">Critical</option>
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <div className="flex items-center gap-2 border border-stone-200 rounded-xl px-3 py-2.5 bg-white">
              <span className="text-xs text-stone-400">Deadline</span>
              <input
                type="date"
                value={workDeadline}
                onChange={(e) => setWorkDeadline(e.target.value)}
                className="text-sm bg-transparent focus:outline-none"
              />
            </div>
            <select
              value={workSlot}
              onChange={(e) => setWorkSlot(e.target.value)}
              className="border border-stone-200 rounded-xl px-3 py-2.5 text-sm bg-white max-w-[220px] focus:outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-100 transition-all"
            >
              <option value="auto">Auto-schedule</option>
              {freeSlots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.day} {s.start} ({formatDuration(s.duration)})
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 bg-stone-900 text-white text-sm font-medium rounded-xl px-5 py-2.5 hover:bg-stone-800 active:scale-[0.98] transition-all shadow-sm shrink-0"
            >
              <IconPlus className="w-4 h-4" />
              Add
            </button>
          </div>
        </form>
      </section>

      {/* -- Unassigned Work -- */}
      {sortedUnassigned.length > 0 && (
        <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)]">
          <div className="flex items-center gap-2 mb-4">
            <IconList className="w-4 h-4 text-stone-400" />
            <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">Unassigned</h2>
            <span className="text-xs text-stone-400 ml-auto">{sortedUnassigned.length} pending</span>
          </div>
          <ul className="space-y-2">
            {sortedUnassigned.map((w) => (
              <li
                key={w.id}
                className="flex items-center gap-3 text-sm py-2.5 px-3 rounded-xl hover:bg-stone-50/60 transition-colors group"
              >
                <button
                  onClick={() => toggleWorkStatus(w.id)}
                  className="w-5 h-5 rounded-md border-2 border-stone-300 flex items-center justify-center hover:border-stone-500 transition-colors shrink-0"
                >
                  <IconCheck className="w-3 h-3 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
                <span className="flex-1 text-stone-700 font-medium">{w.title}</span>
                <span className="text-[11px] text-stone-400 shrink-0 bg-stone-50 px-1.5 py-0.5 rounded-md">
                  {WORK_TYPE_LABELS[w.type]}
                </span>
                <span className="text-xs text-stone-400 shrink-0">{remainingMinutes(w)}m</span>
                {w.deadline && (
                  <span className="text-[11px] text-stone-400 shrink-0">
                    {daysUntil(w.deadline)! <= 0 ? "Due today" : `${daysUntil(w.deadline)}d left`}
                  </span>
                )}
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                    w.priority === "critical"
                      ? "bg-red-100 text-red-700"
                      : w.priority === "high"
                      ? "badge-high"
                      : w.priority === "medium"
                      ? "badge-medium"
                      : "badge-low"
                  }`}
                >
                  {w.priority}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* -- All Work -- */}
      <section className="rounded-2xl bg-white border border-stone-200/60 p-5 sm:p-6 shadow-[var(--ns-shadow)]">
        <div className="flex items-center gap-2 mb-4">
          <IconCheck className="w-4 h-4 text-stone-400" />
          <h2 className="text-sm font-semibold text-stone-700 tracking-tight uppercase">All Work</h2>
          <span className="text-xs text-stone-400 ml-auto">{workItems.length} total</span>
        </div>
        {workItems.length > 0 ? (
          <ul className="space-y-1">
            {[...workItems]
              .sort((a, b) => {
                if (a.status === "completed" && b.status !== "completed") return 1;
                if (a.status !== "completed" && b.status === "completed") return -1;
                return PRIORITY_SCORE[a.priority] - PRIORITY_SCORE[b.priority];
              })
              .map((w) => (
                <li
                  key={w.id}
                  className={`flex items-center gap-3 text-sm py-2.5 px-3 rounded-xl transition-colors ${
                    w.status === "completed" ? "bg-stone-50/40" : "hover:bg-stone-50/60"
                  }`}
                >
                  <button
                    onClick={() => toggleWorkStatus(w.id)}
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                      w.status === "completed" ? "bg-stone-400 border-stone-400" : "border-stone-300 hover:border-stone-500"
                    }`}
                  >
                    {w.status === "completed" && <IconCheck className="w-3 h-3 text-white" />}
                  </button>
                  <span
                    className={`flex-1 font-medium ${
                      w.status === "completed" ? "text-stone-400 line-through" : "text-stone-700"
                    }`}
                  >
                    {w.title}
                  </span>
                  <span className="text-[11px] text-stone-400 shrink-0 bg-stone-50 px-1.5 py-0.5 rounded-md">
                    {WORK_TYPE_LABELS[w.type]}
                  </span>
                  {w.assignedSlotId && (
                    <span className="text-[11px] text-stone-400 shrink-0 bg-stone-50 px-1.5 py-0.5 rounded-md">
                      {freeSlots.find((s) => s.id === w.assignedSlotId)?.day?.slice(0, 3)}{" "}
                      {freeSlots.find((s) => s.id === w.assignedSlotId)?.start}
                    </span>
                  )}
                  <span className="text-xs text-stone-400 shrink-0">{remainingMinutes(w)}m</span>
                  {w.deadline && (
                    <span className="text-[11px] text-stone-400 shrink-0">
                      {daysUntil(w.deadline)! <= 0 ? "Due" : `${daysUntil(w.deadline)}d`}
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                      w.priority === "critical"
                        ? "bg-red-100 text-red-700"
                        : w.priority === "high"
                        ? "badge-high"
                        : w.priority === "medium"
                        ? "badge-medium"
                        : "badge-low"
                    }`}
                  >
                    {w.priority}
                  </span>
                  {w.assignedSlotId && (
                    <button
                      onClick={() => unassignWork(w.id)}
                      className="text-stone-300 hover:text-red-500 ml-1 shrink-0 transition-colors"
                      title="Unassign"
                    >
                      <IconX className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-300 text-center py-8">No work yet. Add your first item above.</p>
        )}
      </section>
    </div>
  );
}