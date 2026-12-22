# Changelog

All notable changes to this project are documented in this file (Keep a Changelog format).

## [Unreleased]
- **A11y & Design System (`[P5-A11y]`)**: Completed full WCAG 2.1 AA pass across `app/globals.css`, `tailwind.config.ts`, `app/layout.tsx`, `app/page.tsx`, and all UI components — replaced non-compliant `#D97706` amber with `#B45309`/`#92400E` (`>= 4.7:1`), eliminated all hardcoded hex colors and `<60%` opacity text, upgraded body/metadata typography to `>= 12px`, added `.skip-link` to `#main-content`, systematic `:focus-visible` outlines, `prefers-reduced-motion` support, A4 `@page` print rules, and automated Node tests (`tests/a11y-design-system.test.mjs`, 13/13 passing).
- Added Principal-grade ARCHITECTURE.md and 20+ task ROADMAP.md for autonomous 6x/day continuous delivery.
