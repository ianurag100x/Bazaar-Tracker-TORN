"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const missingEnv = /Missing environment variable/.test(error.message);
  return (
    <div className="flex flex-col items-start gap-3 p-10">
      <h1 className="text-[24px] font-semibold">{missingEnv ? "The app isn't configured yet" : "Something went wrong"}</h1>
      <p className="max-w-[640px] text-[14px] leading-relaxed text-muted">
        {missingEnv
          ? `${error.message} Add the Supabase keys to .env.local (local) or the Vercel project settings, then reload.`
          : "The page couldn't load. Your data is safe — try again, and if it keeps happening check the server logs."}
      </p>
      {!missingEnv && (
        <button onClick={reset} className="min-h-[42px] rounded-full bg-primary px-4 text-[13.5px] font-semibold text-primary-ink">
          Try again
        </button>
      )}
    </div>
  );
}
