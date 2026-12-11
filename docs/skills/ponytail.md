# Skill Guide: `ponytail`

- **Source Repo:** https://github.com/dietrichgebert/ponytail
- **Role in DaVinci PMS:** Stage 2 (Minimalist, Reuse-First Implementation without sacrificing security or validation)

---

## Why We Use It
AI coding agents often over-engineer new modules—adding redundant npm packages, duplicate helpers, or custom wrappers for things that already exist in `PMS-portal`. Ponytail enforces a **"reuse first, write minimal code"** discipline while strictly preserving **Zod validation, RBAC, branch isolation, and audit logging**.

## Installation
- **Claude Code:**
  ```text
  /plugin marketplace add DietrichGebert/ponytail
  /plugin install ponytail@ponytail
  ```
- **Other Agents:** Reference the Ponytail `SKILL.md` / `AGENTS.md` rules in your project instructions.

## The Ponytail Decision Ladder (Tailored to `PMS-portal`)
Before writing any new function, component, or package installation, check in order:

1. **Does it already exist in `src/lib/`?**
   - Auth & RBAC: `requireAuth()`, `requirePermission()`, `assertBranchAccess()`, `resolveScopedBranchIds()` in `src/lib/permissions.ts` & `src/lib/permissions-core.ts`.
   - Audit & Codes: `recordAuditLog()`, `nextSequenceCode()`, `extractRequestMeta()` in `src/lib/audit.ts`.
   - Errors: `handleApiError()`, `ValidationError`, `ForbiddenError`, `ConflictError`, `NotFoundError` in `src/lib/errors.ts`.
   - File Storage: `savePrivatePatientDocument()`, `readPrivateFile()` in `src/lib/storage.ts`.
2. **Does it already exist in `src/components/`?**
   - UI Primitives: `src/components/ui/*` (Button, Badge, Card, Dialog, DropdownMenu, Select, Tabs, Table, Tooltip).
   - Shared Patterns: `PageHeader`, `StatCard`, `EmptyState`, `AccessDenied` in `src/components/shared/`.
3. **Does an already-installed dependency solve it?**
   - Tables → `@tanstack/react-table` (already installed).
   - Charts → `recharts` (already installed).
   - Forms & Validation → `react-hook-form` + `zod` (already installed).
   - Icons → `lucide-react` (already installed).
   - Notifications → `sonner` (already installed).
4. **Never compromise on:**
   - Server-side `requirePermission()` and `assertBranchAccess()` on every API route & Server Component.
   - `zod` input validation on every `POST` / `PATCH` / `PUT`.
   - Supabase PostgreSQL RPCs (`supabase.rpc(...)`) and advisory locks (`pg_advisory_xact_lock`) where atomicity & concurrency matter.
   - Vitest unit + integration tests in `tests/`.
