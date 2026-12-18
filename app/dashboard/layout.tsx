
import Link from "next/link";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen study-bg">
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-stone-200/60">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-stone-800 flex items-center justify-center">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </div>
            <span className="font-semibold text-sm tracking-tight text-stone-800">
              Productivo
            </span>
          </div>

          <div className="flex items-center gap-5">
            <span className="text-xs text-stone-400 hidden sm:block">
              Productivity planner
            </span>

            <div className="w-px h-4 bg-stone-200 hidden sm:block" />

            <Link
              href="/dashboard"
              className="text-xs text-stone-500 hover:text-stone-900"
            >
              Dashboard
            </Link>

            <Link
              href="/dashboard/courses"
              className="text-xs font-medium text-stone-700 hover:text-stone-900"
            >
              Courses
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {children}
      </main>
    </div>
  );
}
