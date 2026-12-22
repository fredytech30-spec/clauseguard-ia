# ClauseGuard IA — Engineering Roadmap

Each item is a real, verifiable feature or quality upgrade. Mark `[x]` only after `tsc --noEmit` and `next build` succeed.

- [ ] Add V1 vs V2 Contract Comparison diff view (`components/ContractDiffView.tsx`) to highlight clauses revised after negotiation
- [ ] Add custom Agency Playbook Editor (configure max payment terms, liability cap, IP rules) persisted in `localStorage`
- [ ] Add real PDF text extraction support in browser for uploaded `.pdf` files with page count detection
- [ ] Add unit tests for `lib/pii-redactor.ts` and `lib/citation-verifier.ts` (IBAN, NIR, Levenshtein bounds)
- [ ] Add keyboard shortcuts (`Ctrl+K` quick clause search, `J`/`K` navigate findings, `N` open negotiator)
- [ ] Add Contract Renewal & Notice-Period Alert Calculator (auto-extracts tacit renewal dates + ICS calendar export)
- [ ] Add Risk Breakdown Analytics Chart (distribution by clause category: IP, Liability, Payment, Termination)
- [ ] Add NDA & SaaS Supplier specialized playbook rules in `lib/playbooks.ts` with FR/EN redlines
- [ ] Add Export Audit Summary as clean Markdown / JSON report in addition to Print-to-PDF
- [ ] Add Accessibility (WCAG AA) audit: ARIA landmarks, focus traps in modals, high-contrast focus rings
- [ ] Add GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `tsc --noEmit` and `next build`
- [ ] Add interactive "Risk Score Methodology" transparency drawer explaining exact scoring weights
