import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ClauseGuard IA — Audit Contractuel & Redline Instantané',
  description:
    'Détectez les clauses abusives, chiffrez votre exposition financière et générez vos contre-propositions juridiques en quelques secondes. Zéro rétention.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-alabaster text-obsidian font-sans antialiased selection:bg-obsidian/10 selection:text-obsidian">
        {children}
      </body>
    </html>
  );
}
