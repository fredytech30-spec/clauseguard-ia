# ClauseGuard IA

**AI Contract Risk Audit & 1-Click Negotiation Copilot** — built with **Next.js 15, TypeScript, Tailwind CSS v4**, a deterministic **Citation Verifier** (zero-hallucination verbatim quote verification), reversible **PII Redaction**, and **Zero-Retention Privacy**.

## Stack
- **Frontend & API**: Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons
- **AI & Safety**: Groq LLM (`llama-3.3-70b-versatile`) with deterministic legal playbook fallback (`Freelance/MSA`, `Lease/Bail`, `Employment/CDI`, `NDA`), Levenshtein Citation Verifier, IBAN/Email/Phone/SSN PII Redactor

## Quick Start
```bash
npm install
npm run dev
# Open http://localhost:3001
```
Optional: add `GROQ_API_KEY` in `.env.local` for live LLM analysis (works out-of-the-box with deterministic legal playbooks).
