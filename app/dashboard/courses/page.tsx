
"use client";

import { useEffect, useState } from "react";
import type { Course, CourseLesson } from "@/src/types.ts/types";
import {
  loadCourses,
  saveCourse,
  saveLessonProgress,
} from "@/lib/supabase/courses";

export default function CoursesPage() {
  const [courseTitle, setCourseTitle] = useState("");
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchCourses() {
      try {
        const savedCourses = await loadCourses();
        if (active) setCourses(savedCourses);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load courses."
          );
        }
      } finally {
        if (active) setLoadingCourses(false);
      }
    }

    fetchCourses();

    return () => {
      active = false;
    };
  }, []);

  async function importCourse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!courseTitle.trim() || !playlistUrl.trim()) {
      setError("Please enter both a course name and playlist URL.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/youtube-playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlistUrl }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not import this playlist.");
      }

      const lessons: CourseLesson[] = data.lessons.map(
        (lesson: Omit<CourseLesson, "completed" | "minutesWatched">) => ({
          ...lesson,
          completed: false,
          minutesWatched: 0,
        })
      );

      const newCourse: Course = {
        id: crypto.randomUUID(),
        title: courseTitle.trim(),
        playlistId: data.playlistId,
        playlistUrl,
        lessons,
        createdAt: new Date().toISOString(),
      };

      const savedCourse = await saveCourse(newCourse);

      setCourses((previous) => [...previous, savedCourse]);
      setCourseTitle("");
      setPlaylistUrl("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  async function toggleLesson(courseId: string, lessonId: string) {
    const course = courses.find((item) => item.id === courseId);
    const lesson = course?.lessons.find((item) => item.id === lessonId);

    if (!lesson) return;

    const completed = !lesson.completed;

    const updatedCourses = courses.map((item) =>
      item.id !== courseId
        ? item
        : {
            ...item,
            lessons: item.lessons.map((currentLesson) =>
              currentLesson.id === lessonId
                ? {
                    ...currentLesson,
                    completed,
                    minutesWatched: completed
                      ? currentLesson.duration
                      : 0,
                  }
                : currentLesson
            ),
          }
    );

    setCourses(updatedCourses);
    setError("");

    try {
      await saveLessonProgress(
        lessonId,
        completed,
        completed ? lesson.duration : 0
      );
    } catch (err) {
      setCourses(courses);
      setError(
        err instanceof Error
          ? err.message
          : "Could not save lesson progress."
      );
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-stone-400">YOUR LEARNING SPACE</p>
        <h1 className="text-3xl font-semibold text-stone-800 mt-1">
          My Courses
        </h1>
        <p className="text-stone-500 mt-2">
          Import YouTube playlists and keep track of your learning progress.
        </p>
      </div>

      <form
        onSubmit={importCourse}
        className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
      >
        <h2 className="font-semibold text-stone-800 text-lg">
          Import a YouTube playlist
        </h2>

        <div>
          <label className="block text-sm text-stone-600 mb-1">
            Course name
          </label>
          <input
            value={courseTitle}
            onChange={(e) => setCourseTitle(e.target.value)}
            placeholder="e.g. C++ Programming"
            className="w-full border border-stone-200 rounded-lg px-4 py-3 outline-none focus:border-stone-500"
          />
        </div>

        <div>
          <label className="block text-sm text-stone-600 mb-1">
            YouTube playlist URL
          </label>
          <input
            value={playlistUrl}
            onChange={(e) => setPlaylistUrl(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=..."
            className="w-full border border-stone-200 rounded-lg px-4 py-3 outline-none focus:border-stone-500"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={loading || loadingCourses}
          className="bg-stone-800 text-white rounded-lg px-5 py-3 text-sm font-medium disabled:opacity-50"
        >
          {loading ? "Importing playlist..." : "Import course"}
        </button>
      </form>

      {loadingCourses ? (
        <p className="text-sm text-stone-500">Loading your courses...</p>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 bg-white border border-dashed border-stone-300 rounded-2xl">
          <h2 className="text-lg font-medium text-stone-700">
            No courses added yet
          </h2>
          <p className="text-sm text-stone-400 mt-2">
            Import your first YouTube playlist to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {courses.map((course) => {
            const completedCount = course.lessons.filter(
              (lesson) => lesson.completed
            ).length;

            const progress =
              course.lessons.length === 0
                ? 0
                : Math.round(
                    (completedCount / course.lessons.length) * 100
                  );

            return (
              <section
                key={course.id}
                className="bg-white border border-stone-200 rounded-2xl p-6"
              >
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-stone-800">
                      {course.title}
                    </h2>
                    <p className="text-sm text-stone-400 mt-1">
                      {course.lessons.length} lessons
                    </p>
                  </div>
                  <span className="text-sm font-medium text-stone-600">
                    {progress}% complete
                  </span>
                </div>

                <div className="h-2 bg-stone-100 rounded-full mt-4 overflow-hidden">
                  <div
                    className="h-full bg-stone-700 rounded-full transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>

                <div className="mt-6 space-y-3">
                  {course.lessons.map((lesson) => (
                    <div
                      key={lesson.id}
                      className="flex flex-col sm:flex-row gap-4 border-t border-stone-100 pt-4"
                    >
                      <img
                        src={lesson.thumbnail}
                        alt=""
                        className="w-full sm:w-36 aspect-video object-cover rounded-lg bg-stone-100"
                      />

                      <div className="flex-1 min-w-0">
                        <a
                          href={lesson.videoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-stone-800 hover:underline"
                        >
                          {lesson.position}. {lesson.title}
                        </a>
                        <p className="text-sm text-stone-400 mt-1">
                          {lesson.duration} minutes
                        </p>
                      </div>

                      <label className="flex items-center gap-2 text-sm text-stone-600 shrink-0">
                        <input
                          type="checkbox"
                          checked={lesson.completed}
                          onChange={() =>
                            toggleLesson(course.id, lesson.id)
                          }
                          className="w-4 h-4 accent-stone-800"
                        />
                        Completed
                      </label>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
