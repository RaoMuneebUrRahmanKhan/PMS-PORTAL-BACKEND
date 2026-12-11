# Skill Guide: `anthropics/skills`

- **Source Repo:** https://github.com/anthropics/skills
- **Role in DaVinci PMS:** Stage 4 (Document Generation `pdf`/`docx`/`xlsx` & Custom DaVinci `SKILL.md` Authoring)

---

## Why We Use It
A dental PMS requires real-world clinic documents and exports—printable prescriptions, patient invoices, consent forms, and financial spreadsheets—plus repeatable internal engineering skills as the team scales.

## Installation
- **Claude Code:**
  ```text
  /plugin marketplace add anthropics/skills
  /plugin install document-skills@anthropic-agent-skills
  ```
- **Custom Skills:** Use the `skill-creator` pattern (`SKILL.md` with YAML `name` + `description` frontmatter) in `.agents/skills/<skill-name>/SKILL.md`.

## Practical Applications in DaVinci Dental PMS

### 1. Document & Export Workflows (`pdf`, `docx`, `xlsx`)
- **Digital Prescriptions (`RX-XXXXXX`) — `pdf`:** Clean clinic letterhead (DaVinci Dental Clinics + active branch address/phone), patient demographics, doctor PMDC license, medication table, and signature block.
- **Invoices & Payment Receipts (`INV-XXXXXX`) — `pdf`:** Itemized procedures, discounts, payments received, remaining balance in `PKR`.
- **Consent Forms & Clinical Summaries — `docx` / `pdf`:** Exportable treatment estimates and post-op instructions.
- **Financial & Operational Reports — `xlsx` / `csv`:** Multi-sheet Excel workbooks for branch revenue, doctor collections, and inventory stock valuation (`reports:export`, `billing:export`).

### 2. Custom DaVinci Skills to Create (`skill-creator` template)
Create project-specific `SKILL.md` files under `.agents/skills/` as you build Phases 3–7:
- `davinci-module-scaffold`: Enforces `src/modules/<name>/{schemas,service}.ts` + `src/app/api/<name>/route.ts` + Vitest tests + RBAC registration.
- `davinci-pdf-templates`: Standardizes clinic branding, branch header, and `PKR` formatting across all printable PDFs.

### Standard `SKILL.md` Template
```markdown
---
name: davinci-module-scaffold
description: Scaffold a new DaVinci Dental PMS module with Supabase, Zod, RBAC, audit logging, and Vitest tests.
---

# DaVinci Module Scaffold
1. Add tables/RPCs/RLS in `supabase/migrations/` and permissions to `src/lib/rbac-catalog.ts`.
2. Create `src/modules/<module>/schemas.ts` and `src/modules/<module>/service.ts`.
3. Enforce `requirePermission()`, `assertBranchAccess()`, and `recordAuditLog()` in every route.
4. Add unit & integration tests under `tests/`.
```
