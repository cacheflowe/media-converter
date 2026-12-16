# Repository Guidelines

## Shared UI Kit vs. One-Offs

Before adding or restyling controls in `src/toolkitTemplate.ts` or any workflow/panel module, check `src/ui-kit.css` and `src/uiKit.ts`:

1. **Classify each UI element first**:
   - **Shared component**: reusable UI patterns such as segmented toggles (`.ui-segmented`), field labels (`.ui-field-label`), section dividers (`.ui-section-title`), action toolbars (`.ui-toolbar`, `.ui-toolbar--compact`), compact buttons (`.ui-btn-sm`), callout notices (`.ui-callout` + `--warn`/`--danger`/`--success`), helper text (`.ui-hint`), path pills (`.ui-path`), chips (`.ui-chip-list` / `.ui-chip`), switches (`.ui-switch`), inline disclosures (`details.ui-disclosure`), vertical stacks (`.ui-stack`), and stroke SVG icons (`uiIcon()` / `.ui-icon`).
   - **One-off**: domain-specific widgets tied to a single feature (for example, crop drag handles, audio waveform canvases, or caption timeline editors).
2. **Keep shared components in the UI kit**:
   - Put shared styles in `src/ui-kit.css` (imported by `src/style.css` so they work in both the standalone site and `<media-converter>`'s Shadow DOM) using Pico CSS tokens (`--pico-*`).
   - Put shared DOM/icon helpers in `src/uiKit.ts` (`uiButton`, `uiHint`, `uiIcon`, `UI_ICONS`).
   - Do not add per-feature CSS classes that duplicate an existing `.ui-*` primitive. If a new control pattern is reusable across features, promote it into the UI kit rather than keeping it local.

## Icons

- Prefer crisp 24×24 `currentColor` stroke SVGs via `uiIcon()` in `src/uiKit.ts` (`.ui-icon`) over emojis or Unicode arrows/symbols so icons render consistently across platforms and themes.
- **Exception**: folder emojis (`📁` / `📂`) are intentionally kept for legibility in folder paths, chips, and folder pickers.

## Gallery & Documentation

- Whenever you add or update a shared `.ui-*` component, modifier, or `UI_ICONS` entry, add or update its example in `tests/uiKit.html` (and verify both dark and light themes) and document it under **UI kit** in `README.md`.
