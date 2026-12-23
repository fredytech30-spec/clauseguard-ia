# ClauseGuard IA — Principal Engineering Roadmap (20 Tasks)

> Every task must satisfy `ARCHITECTURE.md` and pass `tsc --noEmit` + `next build` (and tests once configured) before checking `[x]` and pushing.

- [x] [P1-Arch] Extraire les contrats de domaine et la source de vérité tarifaire unique (EUR) — `lib/domain/types.ts`, `lib/domain/plans.ts`, `lib/types.ts`, `components/VaultAndBilling.tsx`, `app/page.tsx`
- [ ] [P1-Arch] Implémenter le moteur de scoring pondéré par catégorie juridique (`ip`, `liability`, `payment`, `termination`, `confidentiality`, `compliance`) avec breakdown explicable — `lib/domain/risk-scorer.ts`, `lib/playbooks.ts`
- [ ] [P1-Arch] Extraire le client Groq typé et les validateurs stricts des requêtes/réponses — `lib/infrastructure/groq-client.ts`, `lib/validation/schemas.ts`
- [ ] [P1-Arch] Refactoriser `lib/analyzer-engine.ts` en orchestrateur générateur modulaire (`AsyncGenerator<AuditStreamEvent>`) — `lib/services/audit-orchestrator.ts`, `lib/services/negotiation-service.ts`, `lib/analyzer-engine.ts`
- [ ] [P2-Sec] Durcir les routes API avec validation stricte et rate limiting sliding-window (`429` + `Retry-After`) — `lib/security/rate-limiter.ts`, `app/api/analyze/route.ts`, `app/api/negotiate/route.ts`
- [ ] [P2-Sec] Ajouter les headers de sécurité HTTP et les Error Boundaries Next.js — `next.config.mjs`, `app/error.tsx`, `app/global-error.tsx`, `components/ErrorBoundary.tsx`
- [ ] [P3-Stream] Créer l'endpoint SSE réel `/api/analyze/stream` émettant `pii_redacted`, `segmented`, `finding_detected`, `citations_verified`, `report_ready` — `app/api/analyze/stream/route.ts`
- [ ] [P3-Stream] Brancher le client sur le streaming SSE réel avec timeline live, `AbortController` et `AuditWorkspaceSkeleton` — `hooks/useStreamingAudit.ts`, `components/AuditWorkspaceSkeleton.tsx`, `app/page.tsx`
- [ ] [P3-PDF] Améliorer l'extraction PDF côté client avec comptage réel des pages et détection explicite de PDF scanné — `lib/services/pdf-extractor.ts`, `components/UploadContextPicker.tsx`
- [x] [P4-UX] Créer le système de Toasts flottants zéro-CLS (`aria-live="polite"`) et remplacer tout bandeau inline — `components/ToastProvider.tsx`, `components/VaultAndBilling.tsx`, `app/page.tsx`
- [x] [P4-UX] Créer la Command Palette globale `Cmd+K` / `Ctrl+K` (recherche clauses, actions rapides, focus trap) — `components/CommandPalette.tsx`, `components/Navbar.tsx`, `app/page.tsx`
- [ ] [P4-UX] Implémenter le moteur de diff mot-à-mot LCS et la vue Redline V1 vs V2 Side-by-Side avec delta de score — `lib/domain/diff-engine.ts`, `components/ContractDiffView.tsx`, `components/AuditWorkspace.tsx`
- [ ] [P4-UX] Ajouter le panneau de télémétrie des risques par catégorie et le tiroir « Méthodologie du Score » — `components/RiskTelemetryPanel.tsx`, `components/AuditWorkspace.tsx`
- [ ] [P4-UX] Ajouter les raccourcis clavier power-user (`J`/`K`, `X`, `L`, `N`, `D`, `?`) dans l'AuditWorkspace — `hooks/useAuditShortcuts.ts`, `components/ShortcutsModal.tsx`, `components/AuditWorkspace.tsx`
- [ ] [P4-UX] Ajouter le Playbook Studio personnalisable (plafond responsabilité, délais paiement, PI) persisté en `localStorage` — `components/PlaybookEditor.tsx`, `components/VaultAndBilling.tsx`, `lib/services/audit-orchestrator.ts`
- [ ] [P4-UX] Enrichir les playbooks FR/EN (NDA B2B + Fournisseur SaaS) et l'extracteur de reconduction tacite avec export `.ics` — `lib/playbooks.ts`, `lib/domain/renewal-extractor.ts`, `components/AuditWorkspace.tsx`
- [ ] [P4-UX] Ajouter l'export multi-format (Markdown + JSON + feuille `@media print` A4 complète) et des Empty States illustrés — `lib/services/export-service.ts`, `app/globals.css`, `components/AuditWorkspace.tsx`, `components/VaultAndBilling.tsx`
- [x] [P5-A11y] Passe WCAG 2.1 AA complète (contrastes ambre `#B45309`, skip-link, `:focus-visible`, `prefers-reduced-motion`, taille ≥ 12px) — `app/globals.css`, `app/layout.tsx`, `components/*.tsx`
- [ ] [P5-QA] Ajouter la suite de tests unitaires Node (`node --test`) sur `pii-redactor`, `citation-verifier`, `risk-scorer`, `diff-engine` et `rate-limiter` — `tests/*.test.mjs`, `package.json`
- [ ] [P5-QA] Ajouter le pipeline CI GitHub Actions (`.github/workflows/ci.yml`) et finaliser `CHANGELOG.md` — `.github/workflows/ci.yml`, `CHANGELOG.md`
