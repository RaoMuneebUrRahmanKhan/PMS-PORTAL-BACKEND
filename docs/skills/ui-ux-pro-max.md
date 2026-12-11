# Skill Guide: `ui-ux-pro-max-skill`

- **Source Repo:** https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- **Role in DaVinci PMS:** Stage 1 (Design System Generation before writing UI code)

---

## Why We Use It
Before building new clinical screens (Odontogram, EMR Consultation Workspace, Billing Ledger, Analytics), AI agents tend to invent ad-hoc colors, font sizes, and layouts per page. `ui-ux-pro-max-skill` forces the agent to lock in a cohesive **clinical healthcare design system** first.

## Installation (Optional Local CLI)
```bash
npm install -g ui-ux-pro-max-cli
uipro init --ai claude
```
Or copy the skill folder into your agent's local skills directory (e.g., `.agents/skills/ui-ux-pro-max/`).

## DaVinci Dental PMS Design System Rules
When generating or extending any UI in `src/app/(dashboard)/` or `src/modules/*/components/`:

1. **Domain Persona:** Clinical Healthcare / Dental Practice Management — calm, high-trust, high-legibility, zero visual clutter.
2. **Color Discipline:**
   - Primary clinical accent: **Teal / Emerald** (already used in `appointment_types` `#0d9488` and status badges).
   - Neutral surfaces: Crisp white cards on subtle slate backgrounds (`bg-background`, `border-border`).
   - Semantic statuses: Use existing `APPOINTMENT_STATUS_META` / badge variants (`sky`, `teal`, `indigo`, `amber`, `emerald`, `rose`, `slate`). Never introduce unrequested neon or purple gradients.
3. **Typography:** `Inter` (`--font-inter` in `src/app/layout.tsx`) with `tabular-nums` for currency (`PKR`), tooth numbers, codes (`PAT-XXXXXX`, `INV-XXXXXX`), and time slots.
4. **Layout Patterns:**
   - **Data-Dense Tables:** `@tanstack/react-table` with sticky headers, compact row height, and clear filter toolbars.
   - **Chairside Clinical Workspace (Phase 3):** Split-pane or tabbed layout so dentists can view Patient Medical Alerts (allergies/conditions) + Odontogram + Consultation Notes without losing context.
   - **Charts:** Use `recharts` (already installed) with restrained 2–4 color clinical palettes and clear axis labels.
