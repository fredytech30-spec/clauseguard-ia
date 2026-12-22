# ClauseGuard IA — Principal Architecture & Design Charter

## 1. Target Clean Architecture
- `lib/domain/`: Pure domain logic (`types.ts`, `risk-scorer.ts`, `diff-engine.ts`, `renewal-extractor.ts`, `plans.ts`) — zero React/HTTP coupling.
- `lib/services/`: Orchestrated use-cases (`audit-orchestrator.ts` AsyncGenerator for real SSE streaming, `negotiation-service.ts`, `pdf-extractor.ts` client-side PDF extraction, `export-service.ts`).
- `lib/infrastructure/`: Typed external adapters (`groq-client.ts` with timeout, bounded retry, and strict schema validation).
- `lib/validation/` & `lib/security/`: Strict request/response validation, sliding-window rate limiter (`429` + `Retry-After`), HTTP security headers (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`), Error Boundaries (`app/error.tsx`, `app/global-error.tsx`).
- `app/api/analyze/stream/route.ts`: Real SSE (`text/event-stream`, `Cache-Control: no-store`, `X-Zero-Retention: enforced`).

## 2. Charte de Perfection Visuelle, WCAG 2.1 AA & Performance (Bloquante)
1. **Tokens & Typographie** : Zéro hexadécimal en dur dans les composants ; `tabular-nums` sur tous scores/montants/pages ; corps `14px–16px`, minimum `12px` (badges mono `11px` uppercase).
2. **Contraste WCAG AA (≥ 4.5:1)** : Remplacer `#D97706` sur fond clair par `#B45309`/`#92400E` (`≥ 5.0:1`), jamais d'opacité `< 60%` sur le texte ; `:focus-visible` systématique (`ring-2`).
3. **Skeleton Loaders & Zéro CLS (`< 0.05`)** : Skeleton miroir (`AuditWorkspaceSkeleton`) + timeline SSE live remplaçant tout spinner nu ou faux timer.
4. **États Vides Actionnables** : Motif SVG sobre + titre orienté valeur + CTA primaire.
5. **Micro-Interactions (`< 220ms`) & `prefers-reduced-motion`** : Transitions GPU (`transform`, `opacity`) uniquement ; modales avec `Escape`, focus trap et scroll-lock.
6. **Toasts Flottants (`aria-live="polite"`)** : Zéro bandeau inline causant un décalage de mise en page.
7. **Print / PDF Qualité Cabinet** : `@page { size: A4; margin: 14mm 16mm; }`, `print-color-adjust: exact`, `break-inside: avoid`, `.no-print`.
