# Skill Guide: `unslop`

- **Source Repo:** https://github.com/heydamir/unslop
- **Role in DaVinci PMS:** Stage 3 (9-Pass UI Audit & Polish to eliminate "vibecoded" AI slop)

---

## Why We Use It
AI-generated UIs frequently suffer from telltale "slop": generic purple gradients, glowing box-shadows, emoji characters in headings/buttons, inconsistent card padding, and weak visual hierarchy. `unslop` acts as a senior designer's redline review.

## Installation
Clone or add `heydamir/unslop` to your agent's skills directory (`.agents/skills/unslop/SKILL.md`) and invoke it after building any new page or component.

## The 9-Pass Clinical UI Audit Checklist

Run these 9 passes on every new screen (`/dental-records`, `/odontogram`, `/treatments`, `/billing`, `/reports`, etc.):

1. **Spacing:** Consistent `space-y-6` page rhythm, uniform card padding (`p-4` / `p-6`), aligned form grid gaps (`gap-4`).
2. **Color:** Remove unrequested gradients, neon glows, or decorative blobs. Keep clinical surfaces neutral and reserve color for status semantics and primary CTAs.
3. **Icons:** Use `lucide-react` exclusively at consistent stroke widths and sizes (`h-4 w-4` in buttons/nav, `h-3.5 w-3.5` in badges). **Zero emojis** in UI labels, headers, or table cells.
4. **Copy:** Crisp, clinical, domain-accurate labels (e.g., `"Record Payment"`, `"Tooth #16 (FDI)"`, `"Outstanding Balance"`). Remove filler marketing phrases.
5. **Typography:** Clear hierarchy (`PageHeader` title vs section `CardTitle` vs muted metadata). Use `tabular-nums` for `PKR` amounts, dates, and IDs.
6. **Layout:** Ensure responsive behavior on both clinic desktop monitors and reception tablets; no horizontal overflow in tables.
7. **Details & States:** Every async action must have loading (`Loader2`), empty (`EmptyState`), error (`toast.error`), and permission-denied (`AccessDenied`) states.
8. **Visuals:** Clean borders (`border`), subtle shadows only where elevation is functional (dialogs, dropdowns), no decorative clutter.
9. **Motion:** Subtle, purposeful transitions only (e.g., dialog/dropdown open states); no distracting animations in clinical workflows.
