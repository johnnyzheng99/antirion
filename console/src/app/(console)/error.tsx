'use client';

import { useEffect } from 'react';

import { ErrorState } from '@/components/ui/states';

/** Catches client errors on console pages instead of the framework's generic fatal screen. */
export default function ConsoleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-[50vh] items-center justify-center bg-raised px-gutter">
      <ErrorState error={error} onRetry={reset} subject="this page" />
    </div>
  );
}