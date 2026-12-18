export interface TimetableEntry {
  id: string;
  day: string;
  start: string;
  end: string;
  subject: string;
  room: string | null;
  teacher: string | null;
  isCancelled: boolean;
  cancelledAt?: string;
}

export type WorkType =
  | "ambition"
  | "course"
  | "project"
  | "research"
  | "assignment"
  | "ongoing";

export interface WorkItem {
  id: string;
  title: string;
  type: WorkType;
  estimatedMinutes: number;
  minutesSpent: number;
  deadline: string | null; // ISO date string YYYY-MM-DD
  priority: "critical" | "high" | "medium" | "low";
  assignedSlotId: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  status: "pending" | "in_progress" | "completed" | "archived";
  createdAt: string;
}

export interface PersonalBlock {
  id: string;
  label: string;
  days: string[]; // e.g. ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]
  start: string; // HH:MM
  end: string; // HH:MM
  isProtected: boolean;
  color?: string;
}

export interface UserProfile {
  name: string;
  dayStart: string;
  dayEnd: string;
  personalBlocks: PersonalBlock[];
}

export interface FreeSlot {
  id: string;
  day: string;
  start: string;
  end: string;
  duration: number;
  source: "gap" | "cancelled";
  originalEventId?: string;
}

// Legacy types for localStorage migration
export interface LegacyBucketTask {
  id: string;
  title: string;
  estimatedMinutes: number;
  priority: "high" | "medium" | "low";
  completed: boolean;
  assignedSlotId: string | null;
}
export interface CourseLesson {
  id: string;
   youtubeVideoId?: string;
  title: string;
  description: string;
  position: number;
  duration: number;
  thumbnail: string;
  videoUrl: string;
  completed: boolean;
  minutesWatched: number;
 
}

export interface Course {
  id: string;
  title: string;
  playlistId: string;
  playlistUrl: string;
  lessons: CourseLesson[];
  createdAt: string;
}
export interface CourseLesson {
  id: string;
  title: string;
  description: string;
  position: number;
  duration: number;
  thumbnail: string;
  videoUrl: string;
  completed: boolean;
  minutesWatched: number;
}

export interface Course {
  id: string;
  title: string;
  playlistId: string;
  playlistUrl: string;
  lessons: CourseLesson[];
  createdAt: string;
}