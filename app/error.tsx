'use client';

import { ErrorFallbackView } from '@/components/ErrorBoundary';

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main-content"
      className="flex min-h-[75vh] items-center justify-center bg-alabaster px-4 py-16 sm:px-6"
    >
      <ErrorFallbackView
        lang="fr"
        digest={error.digest}
        onReset={reset}
        onReturnHome={() => {
          if (typeof window !== 'undefined') {
            window.location.assign('/');
          }
        }}
      />
    </main>
  );
}
