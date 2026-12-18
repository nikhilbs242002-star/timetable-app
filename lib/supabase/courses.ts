
import { createClient } from "@/lib/supabase/client";
import type { Course, CourseLesson } from "@/src/types.ts/types";

export async function saveCourse(course: Course): Promise<Course> {
  const supabase = createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) throw new Error("Please sign in first.");

  // Save the course.
  const { data: savedCourse, error: courseError } = await supabase
    .from("courses")
    .insert({
      user_id: user.id,
      title: course.title,
      source_type: "youtube",
      playlist_url: course.playlistUrl,
      playlist_id: course.playlistId,
      total_lessons: course.lessons.length,
    })
    .select("id")
    .single();

  if (courseError) throw courseError;

  if (course.lessons.length === 0) {
    return { ...course, id: savedCourse.id };
  }

  // Save the individual lessons.
  const lessonRows = course.lessons.map((lesson) => ({
    user_id: user.id,
    course_id: savedCourse.id,
    title: lesson.title,
    description: lesson.description,
    youtube_video_id: lesson.youtubeVideoId ?? lesson.id,
    video_url: lesson.videoUrl,
    thumbnail_url: lesson.thumbnail,
    duration_seconds: Math.round(lesson.duration * 60),
    position: lesson.position,
  }));

  const { data: savedLessons, error: lessonsError } = await supabase
    .from("course_lessons")
    .insert(lessonRows)
    .select("id, youtube_video_id");

  if (lessonsError) {
    await supabase.from("courses").delete().eq("id", savedCourse.id);
    throw lessonsError;
  }

  // Replace YouTube IDs with database lesson IDs.
  const lessons: CourseLesson[] = savedLessons.map((saved) => {
    const original = course.lessons.find(
      (lesson) => (lesson.youtubeVideoId ?? lesson.id) === saved.youtube_video_id
    );

    if (!original) {
      throw new Error("Could not match a saved lesson.");
    }

    return {
      ...original,
      id: saved.id,
      youtubeVideoId: saved.youtube_video_id,
    };
  });

  return {
    ...course,
    id: savedCourse.id,
    lessons,
  };
}

export async function loadCourses(): Promise<Course[]> {
  const supabase = createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) return [];

  // Load the user's courses.
  const { data: courseRows, error: coursesError } = await supabase
    .from("courses")
    .select("*")
    .eq("user_id", user.id)
    .eq("is_deleted", false)
    .eq("is_archived", false)
    .order("created_at", { ascending: false });

  if (coursesError) throw coursesError;
  if (!courseRows.length) return [];

  const courseIds = courseRows.map((course) => course.id);

  // Load lessons belonging to those courses.
  const { data: lessonRows, error: lessonsError } = await supabase
    .from("course_lessons")
    .select("*")
    .in("course_id", courseIds)
    .eq("user_id", user.id)
    .eq("is_deleted", false)
    .order("position", { ascending: true });

  if (lessonsError) throw lessonsError;

  const lessonIds = lessonRows.map((lesson) => lesson.id);

  // Load saved progress.
  let progressRows: {
    lesson_id: string;
    is_completed: boolean;
    watched_seconds: number;
  }[] = [];

  if (lessonIds.length > 0) {
    const { data, error: progressError } = await supabase
      .from("lesson_progress")
      .select("lesson_id, is_completed, watched_seconds")
      .in("lesson_id", lessonIds)
      .eq("user_id", user.id);

    if (progressError) throw progressError;
    progressRows = data ?? [];
  }

  const progressMap = new Map(
    progressRows.map((progress) => [progress.lesson_id, progress])
  );

  return courseRows.map((course) => {
    const lessons: CourseLesson[] = lessonRows
      .filter((lesson) => lesson.course_id === course.id)
      .map((lesson) => {
        const progress = progressMap.get(lesson.id);

        return {
          id: lesson.id,
          youtubeVideoId: lesson.youtube_video_id ?? undefined,
          title: lesson.title,
          description: lesson.description ?? "",
          position: lesson.position,
          duration: (lesson.duration_seconds ?? 0) / 60,
          thumbnail: lesson.thumbnail_url ?? "",
          videoUrl: lesson.video_url ?? "",
          completed: progress?.is_completed ?? false,
          minutesWatched: (progress?.watched_seconds ?? 0) / 60,
        };
      });

    return {
      id: course.id,
      title: course.title,
      playlistId: course.playlist_id ?? "",
      playlistUrl: course.playlist_url ?? "",
      lessons,
      createdAt: course.created_at,
    };
  });
}

export async function saveLessonProgress(
  lessonId: string,
  completed: boolean,
  minutesWatched: number
): Promise<void> {
  const supabase = createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) throw new Error("Please sign in first.");

  const watchedSeconds = Math.max(
    0,
    Math.round(minutesWatched * 60)
  );

  const now = new Date().toISOString();

  const { error } = await supabase
    .from("lesson_progress")
    .upsert(
      {
        user_id: user.id,
        lesson_id: lessonId,
        is_completed: completed,
        watched_seconds: watchedSeconds,
        last_watched_at: now,
        completed_at: completed ? now : null,
      },
      {
        onConflict: "user_id,lesson_id",
      }
    );

  if (error) throw error;
}
