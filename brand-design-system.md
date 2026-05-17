# Brand Design System

> Design reference for dashboard rebranding and component updates.

---

## 1. Color Palette

### Primary Colors

| Name | Hex | Usage |
|---|---|---|
| Mint | `#AAFFC7` | Highlights, success states, accent backgrounds |
| Sage | `#67C090` | Primary interactive elements, chart fill #1 |
| Teal | `#215B63` | Headers, section backgrounds, chart fill #2 |
| Navy | `#124170` | Primary text, deep backgrounds, chart fill #3 |

### Extended Usage

- **Backgrounds**: Use `#124170` (Navy) for dark mode surfaces, white/off-white for light mode
- **Text on dark**: `#AAFFC7` (Mint) for headings, white for body
- **Text on light**: `#215B63` (Teal) for headings, `#124170` (Navy) for body
- **Borders & dividers**: `#67C090` at 30% opacity

### Chart Color Sequence

When rendering multi-series charts, use colors in this order to ensure contrast and hierarchy:

1. `#67C090` — Sage
2. `#215B63` — Teal
3. `#AAFFC7` — Mint
4. `#124170` — Navy
5. Mint at 50% opacity (for secondary/background series)

---

## 2. Typography

### Typefaces

| Role | Font | Weight | Notes |
|---|---|---|---|
| Display / Hero | DM Serif Display | 400 (Regular) | Titles, KPI numbers, section heroes |
| UI / Body | Lato | 400, 700 | Labels, body text, tooltips |
| Dense UI | Neue Haas Grotesk | 400, 500 | Data tables, axis labels, small caps |

### Scale

| Level | Font | Size | Line Height | Use |
|---|---|---|---|---|
| H1 | DM Serif Display | 40px | 1.15 | Page titles |
| H2 | DM Serif Display | 28px | 1.2 | Section titles |
| H3 | Neue Haas Grotesk 500 | 20px | 1.3 | Card headers |
| Body | Lato 400 | 15px | 1.6 | General body text |
| Label | Lato 700 | 12px | 1.4 | Tags, badges, metadata |
| Data | Neue Haas Grotesk 400 | 13px | 1.5 | Table cells, axis ticks |

### Rules

- Never mix DM Serif Display with Neue Haas Grotesk at the same level — one is for editorial weight, the other for precision.
- Avoid italic on Neue Haas Grotesk in dense data contexts — it reduces legibility.
- KPI numbers: DM Serif Display 48–64px with Lato label underneath.

---

## 3. Spacing & Sizing Scale

Use a base-4 scale for consistency across components:

| Token | Value | Usage |
|---|---|---|
| `space-1` | 4px | Icon padding, tight inline gaps |
| `space-2` | 8px | Internal component padding |
| `space-3` | 12px | Between related elements |
| `space-4` | 16px | Card padding (default) |
| `space-6` | 24px | Section inner padding |
| `space-8` | 32px | Between cards/sections |
| `space-12` | 48px | Page-level vertical rhythm |

### Border Radius

| Token | Value | Usage |
|---|---|---|
| `radius-sm` | 4px | Badges, tags |
| `radius-md` | 8px | Cards, inputs |
| `radius-lg` | 16px | Modals, large panels |
| `radius-pill` | 999px | Buttons, chips |

---

## 4. Component Guidelines

### Buttons

- **Primary**: Background `#67C090`, text `#124170`, `radius-pill`, Lato 700 14px
- **Secondary**: Border `#215B63`, text `#215B63`, transparent background
- **Destructive**: Border red, text red — avoid filled red in this palette
- Min height: 40px. Padding: 10px 20px.

### Cards / Panels

- Background: white (light) or `#124170` at 90% (dark)
- Border: 1px solid `#67C090` at 25% opacity
- Border radius: `radius-md` (8px)
- Padding: `space-6` (24px)
- Drop shadow (light mode): `0 2px 12px rgba(18, 65, 112, 0.08)`

### Badges / Tags

- Use Mint `#AAFFC7` background with Teal `#215B63` text for positive states
- Use Navy `#124170` background with white text for neutral/info
- Font: Lato 700, 11px, uppercase with 0.5px letter-spacing

### Data Tables

- Header row: background `#215B63`, text white, Neue Haas Grotesk 500 13px
- Body rows: alternate white / `#AAFFC7` at 12% for zebra striping
- Cell padding: 10px 16px

---

## 5. Dashboard-Specific Guidelines

### Layout Grid

- Keep sidebars and top bars with the same mechanism and behaviour and size
- **Content area**: fluid, max-width 1440px, padding 32px
- **Card grid**: 12-column, gap 24px
- **KPI strip**: 4 cards across on desktop, 2 on tablet, 1 on mobile

### Chart Rules

1. Always label axes in Neue Haas Grotesk 12px, color `#215B63`
2. Gridlines: `#67C090` at 15% opacity, 1px, dashed
3. Tooltips: white background, `radius-sm`, Navy text, Lato 13px, subtle shadow
4. Legend: below chart, horizontal, Lato 12px
5. Empty state: centered, Teal icon + "No data available" in Neue Haas Grotesk

### KPI Cards

```
┌─────────────────────────────┐
│  LABEL (Lato 700, 11px)     │
│                             │
│  48px DM Serif Display      │  ← The number
│  +12.4%  ↑  (Sage color)   │  ← Trend
└─────────────────────────────┘
```

---

## 6. Logo & Icon Usage

- Maintain minimum clearspace of `space-4` (16px) around the logo on all sides
- Do not recolor the logo — use the approved dark/light variants
- Icons: use a single icon library consistently Phosphor; stroke weight 1.5px; size 16px inline, 20px standalone
- Never use filled icons alongside outlined icons in the same context

---

## 7. Light Mode & Dark Mode

### Light Mode

**Backgrounds**

- Page background: `#F7FAFA` (near-white with a cool tint)
- Card / panel background: `#FFFFFF`
- Sidebar background: `#FFFFFF` with a `#67C090` at 10% left border accent

**Text**

- Headings (H1, H2): `#215B63` (Teal)
- Body text: `#124170` (Navy)
- Muted / secondary text: `#124170` at 50% opacity
- Labels & captions: `#215B63` at 70%

**Interactive Elements**

- Primary button: background `#67C090`, text `#124170`
- Secondary button: border `#215B63`, text `#215B63`, transparent bg
- Input borders: `#67C090` at 40%; focused: `#215B63` solid
- Active nav item: `#AAFFC7` background, `#215B63` text

**Charts**

- Axis labels: `#215B63`
- Gridlines: `#67C090` at 15% opacity
- Tooltips: white bg, `#124170` text, `0 4px 16px rgba(18,65,112,0.1)` shadow

**Shadows & Borders**

- Card shadow: `0 2px 12px rgba(18, 65, 112, 0.07)`
- Dividers: `#67C090` at 20% opacity

---

### Dark Mode

**Backgrounds**

- Page background: `#0C2D45` (deeper than Navy, avoids pure black)
- Card / panel background: `#124170` (Navy)
- Elevated surfaces (modals, dropdowns): `#1A4F72`
- Sidebar background: `#0C2D45` with `#67C090` at 20% left border accent

**Text**

- Headings (H1, H2): `#AAFFC7` (Mint)
- Body text: `#E8F8F1` (off-white, warm enough to avoid harsh contrast)
- Muted / secondary text: `#AAFFC7` at 50% opacity
- Labels & captions: `#67C090`

**Interactive Elements**

- Primary button: background `#67C090`, text `#124170` (same as light — it pops on dark)
- Secondary button: border `#67C090`, text `#AAFFC7`, transparent bg
- Input borders: `#215B63`; focused: `#67C090` solid
- Active nav item: `#215B63` background, `#AAFFC7` text

**Charts**

- Axis labels: `#67C090`
- Gridlines: `#AAFFC7` at 10% opacity
- Tooltips: `#1A4F72` bg, `#E8F8F1` text, `0 4px 16px rgba(0,0,0,0.3)` shadow

**Shadows & Borders**

- Card shadow: `0 2px 16px rgba(0, 0, 0, 0.25)`
- Dividers: `#215B63` solid (no opacity needed on dark)

---

### Mode Switching Rules

- Never invert images or logos — use dedicated light/dark logo variants
- Mint `#AAFFC7` should only appear as a **text or icon color** in dark mode, never as a large background fill
- Charts use the same color sequence in both modes — only the axis/grid colors change
- Always test KPI numbers in both modes — DM Serif Display at large sizes can look heavier on dark backgrounds; adjust font-weight perception with letter-spacing if needed (`letter-spacing: 0.01em`)

---

## 8. Do's and Don'ts

| ✅ Do | ❌ Don't |
|---|---|
| Use DM Serif for big numbers and titles | Use DM Serif for body copy or small text |
| Keep chart palette to the 4-color sequence | Introduce off-brand colors in charts |
| Use Mint as a highlight/accent | Use Mint as a primary background color |
| Apply Navy for text on light backgrounds | Use Teal as body text (too low contrast) |
| Maintain 8px grid alignment | Mix arbitrary spacing values |

---

*Last updated: May 2026 — for questions, reach out to the design lead.*
