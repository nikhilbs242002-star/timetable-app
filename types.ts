export interface TimetableEntry {
  day: string;
  start: string;
  end: string;
  subject: string;
  room: string | null;
  teacher: string | null;
}   