'use client';

import { ErrorFallbackView } from '@/components/ErrorBoundary';
import './globals.css';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-alabaster text-obsidian font-sans antialiased">
        <main
          id="main-content"
          className="flex min-h-screen items-center justify-center px-4 py-16 sm:px-6"
        >
          <ErrorFallbackView
            lang="fr"
            title="Interruption critique de l’application"
            description="L’interface principale a rencontré une erreur inattendue. Réessayez ou revenez à l’accueil pour démarrer une nouvelle session sécurisée."
            digest={error.digest}
            onReset={reset}
            onReturnHome={() => {
              if (typeof window !== 'undefined') {
                window.location.assign('/');
              }
            }}
          />
        </main>
      </body>
    </html>
  );
}
