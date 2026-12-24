# Dawha (دَوْحة) Design System

This document defines the visual language, design tokens, reusable UI components, and page-composition patterns of **Dawha (دَوْحة)**—an Arabic-first (`dir="rtl"`), archival research environment for genealogy, historical sources, and geography.

It is extracted directly from the production web application (`apps/web/src/styles.css`, `apps/web/tailwind.config.ts`, `apps/web/src/routes/index.tsx`, `apps/web/src/routes/sources.tsx`, and shared components) so future pages and companion digital products can scale with the same editorial taste and structural consistency.

---

## 1. Design Philosophy & Taste

Dawha’s aesthetic is **archival editorial meets modern research instrument**—grounded in *paper, ink, and epistemic honesty*.

1. **Paper & Ink, Not SaaS Chrome:** Every screen sits on a warm parchment canvas (`#E9DFC9`) with translucent paper cards (`#F3EBDD`) and crisp hairline borders (`#CDBFA9`). Depth comes from subtle tonal layering and contrast anchors rather than heavy blur shadows or glossy gradients.
2. **Dark-Ink Contrast Anchors:** To prevent warm parchment from feeling flat, key conceptual moments—the landing hero visual, the 4-layer methodology stack, the atlas preview panel, and the stacked-sheets source graphic—switch to deep sepia-charcoal ink (`#2D2520`) accented with sand (`#C79D62`), clay (`#B66F4D`), and parchment typography.
3. **Sharp Architecture, Soft Controls:** Editorial containers (hero splits, panels, metric cards, source cards, stat strips) use **sharp `0px` corners** with `1px solid var(--rule)` borders, evoking printed folios and index cards. Interactive controls (buttons, inputs, nav items, icon buttons) use **soft `6px–12px` radii**, and status metadata uses **`999px` pills**.
4. **Epistemic Honesty by Design:** The UI never flattens a primary source, a researcher’s claim, an interpretation, a system finding, an open question, and a dispute into the same visual weight. Status is never encoded by color alone—every epistemic state pairs color with an icon, glyph, border accent, or line style (solid, dashed, hollow, or seal).
5. **RTL-First with Deliberate LTR Islands:** The entire shell flows right-to-left (`dir="rtl"`, `lang="ar"`) using CSS logical properties (`border-inline-start`, `margin-inline-start`, `padding-inline-end`). Technical inputs (IDs, code, URLs) and pan/zoom image stages explicitly switch to `direction: ltr`.
6. **Honest System States:** Demo data and unavailable backends are styled in the *same* warm palette (`.demo-banner`, `.dashboard-unavailable`)—never as foreign red/blue alerts—so warnings feel native and trustworthy.

---

## 2. Brand Identity & Assets

- **Brand Mark (`apps/web/src/components/BrandMark.tsx`):** A rust-colored three-figure genealogy mark (`apps/web/src/assets/brand/mark.png`), derived from master artwork in `docs/Logos/` via `apps/web/scripts/prepare-brand-assets.py`.
- **Paper Chip Rule:** The mark is always housed inside `.brand-mark` (`39×39px` desktop, `30×30px` mobile, `border-radius: 12px`, `background: var(--white-warm)`, `border: 1px solid var(--rule)`). Never place the rust mark on a dark `--ink` tile.
- **Wordmark Pairing:** The mark is decorative (`alt=""`) and is always paired with the Arabic text **دَوْحة** set in `Noto Kufi Arabic` (`700`, `letter-spacing: -0.04em`).
- **Adaptive Favicons & Theme Color (`apps/web/index.html`):**
  - Light mode: `#E9DFC9` theme color; rust mark (`#994438`) on `#E9DFC9` (`favicon-light-32.png`).
  - Dark mode: `#2D2520` theme color; parchment mark (`#F3EBDD`) on `#2D2520` (`favicon-dark-32.png`).

---

## 3. Design Tokens

All core tokens are defined in `:root` (`apps/web/src/styles.css`) and mirrored in `apps/web/tailwind.config.ts`.

### 3.1 Color Palette

| Token | Hex / Value | Role & Usage |
| :--- | :--- | :--- |
| `--canvas` | `#E9DFC9` | Base page background (paired with a subtle top-corner radial sand glow `rgba(199, 157, 98, 0.12)`). |
| `--surface` | `#F3EBDD` | Primary card, modal, input, and hero copy background (often used at `0.46–0.78` alpha over `--canvas`). |
| `--surface-deep` | `#EADFC9` | Secondary paper tint for table headers, nested avatars, and middle stacked sheets. |
| `--white-warm` | `#FBF5E9` | Highest-luminance warm paper for brand chip, button labels on dark/red fills, and inner record rows. |
| `--ink` | `#2D2520` | Primary typography, active nav background, dark editorial anchor panels, and high-contrast CTAs. |
| `--muted` | `#6E6257` | Secondary body copy, metadata, inactive nav links, and form labels. |
| `--disabled` | `#AAA091` | Placeholders, keyboard shortcut hints (`kbd`), muted counters, and unresolved accents. |
| `--rule` | `#CDBFA9` | Hairline `1px` borders, dividers, table rules, and subtle hover washes (`rgba(205, 191, 169, 0.25)`). |
| `--red` | `#994438` | Primary brand action (`.primary-button`), editorial emphasis (`<em>`), active tab underlines, disputes, and open questions. |
| `--red-deep` | `#7E332C` | Hover state for primary actions, disputed text, and destructive confirmations. |
| `--clay` | `#B66F4D` | Warm terracotta accent for claims, avatars, card hover borders, callout banners (`.research-invite`), and demo accents. |
| `--olive` | `#747153` | Archival grounding: verified sources, license OK pills, methodology notes, and safe-workspace footnotes. |
| `--sand` | `#C79D62` | Highlight accent on dark `--ink` panels, blockquote rules (`2px solid var(--sand)`), live status dots, and decorative orbits. |

### 3.2 Epistemic & Status Vocabularies

#### A. Epistemic Tones (`StatusBadge`, `apps/web/src/components/StatusBadge.tsx`)
| Tone | Arabic Label | Icon (`lucide-react`) | Text Color | Background | Border |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `source` | مصدر | `FileText` | `var(--olive)` | `rgba(116, 113, 83, 0.10)` | `rgba(116, 113, 83, 0.22)` |
| `claim` | ادعاء | `ScanSearch` | `#955234` | `rgba(182, 111, 77, 0.10)` | `rgba(182, 111, 77, 0.24)` |
| `interpretation` | تفسير | `GitBranch` | `var(--ink)` | `rgba(45, 37, 32, 0.08)` | `rgba(45, 37, 32, 0.14)` |
| `finding` | ملاحظة النظام | `Lightbulb` | `var(--red)` | `rgba(153, 68, 56, 0.08)` | `rgba(153, 68, 56, 0.18)` |
| `question` | سؤال مفتوح | `MessageCircleQuestion` | `var(--red)` | `rgba(153, 68, 56, 0.08)` | `rgba(153, 68, 56, 0.20)` |
| `disputed` | متنازع عليه | `AlertTriangle` | `var(--red-deep)` | `rgba(153, 68, 56, 0.13)` | `rgba(153, 68, 56, 0.32)` |

#### B. Spatial & Atlas Statuses (`apps/web/src/lib/map-vocabulary.ts`)
Used across the landing `MapPreview` and full Atlas so status survives grayscale and print:
| Status | Arabic Label | Glyph | Fill | Stroke | Contour / Geometry |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `documented` | موثق | `●` | `#2D2520` | `#2D2520` | Solid ink disc |
| `interpreted` | مقروء | `◐` | `#B66F4D` | `#6E6257` | Dashed contour |
| `platform_inferred` | استنتاجي | `▣` | `#747153` | `#747153` | Dashed stamp ring (`seal: true`) |
| `disputed` | متنازع عليه | `◍` | `#994438` | `#994438` | Solid red alert contour |
| `unresolved` | غير محسوم | `○` | `rgba(45,37,32,0.04)` | `#8B8176` | Hollow dashed ring (`hollow: true`) |

#### C. Review Triage Lanes (`TriageLaneBadge`, `apps/web/src/lib/triage.ts`)
Used in high-throughput verification queues:
- `auto_verified` (**محقَّق آلياً — موافقة بضغطة**): Green dot (`bg-green-700`) on `bg-green-50 text-green-900 border-green-700`.
- `quick_confirm` (**تأكيد سريع**): Amber dot (`bg-amber-500`) on `bg-amber-50 text-amber-900 border-amber-700`.
- `manual_review` (**مراجعة يدوية مطلوبة**): Red dot (`bg-red-700`) on `bg-red-50 text-red-900 border-red-700`.

### 3.3 Typography

Three Google Fonts work together to separate editorial voice, Arabic readability, and archival metadata:

- **Display / Editorial Headings:** `"Noto Kufi Arabic", sans-serif` (weights `400`, `500`, `600`, `700`)
- **UI & Body Prose:** `"IBM Plex Sans Arabic", "Noto Sans Arabic", sans-serif` (weights `300`, `400`, `500`, `600`, `700`)
- **Metadata, Counters, Kickers & Shortcuts:** `"IBM Plex Mono", monospace` (weights `400`, `500`)

| Role | Font Family | Size | Weight | Line Height | Tracking | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Landing Hero H2 | `Noto Kufi Arabic` | `clamp(34px, 4.2vw, 60px)` | `600` | `1.35` | `-0.08em` | `<em>` colored `--red`, `font-style: normal` |
| Sources Hero H2 | `Noto Kufi Arabic` | `clamp(26px, 3.4vw, 42px)` | `500` | `1.5` | `-0.045em` | `<em>` colored `--red`, `font-style: normal` |
| Page Title (H1) | `Noto Kufi Arabic` | `clamp(24px, 3vw, 36px)` | `600` | `1.3` | `-0.055em` | Used in `TopBar` |
| Callout Banner H2 | `Noto Kufi Arabic` | `clamp(28px, 4vw, 47px)` | `500` | `1.45` | `-0.08em` | `<span>` highlighted in `--sand` |
| Section Heading (H2) | `Noto Kufi Arabic` | `20px` | `600` | `1.5` | `-0.04em` | Used in `SectionHeading` & major panels |
| Metric Value | `IBM Plex Mono` | `23px–30px` | `500` | `1.0` | `-0.07em` | `font-variant-numeric: tabular-nums` |
| Hero Lead Body | `IBM Plex Sans Arabic` | `14px` | `400` | `2.0` | `0` | Max width `520px–560px`, color `--muted` |
| Page Lead / Nav | `IBM Plex Sans Arabic` | `13px` | `400–600` | `1.9` | `0` | Primary nav links & topbar description |
| Card Title / Body | `IBM Plex Sans Arabic` | `11px–13px` | `600` / `400` | `1.7–1.8` | `0` | Compact editorial density |
| Eyebrow / Kicker | `IBM Plex Mono` | `9px–10px` | `500` | `1.6` | `0.075em` | `text-transform: uppercase`, color `--muted` |
| Micro Meta / Pills | `IBM Plex Mono` / Sans | `8px–10px` | `400–500` | `1.5–1.6` | `0` | Counts, timestamps, compact pills |

### 3.4 Elevation, Borders & Radius

- **Shadows:**
  - `--shadow-soft`: `0 18px 45px rgba(74, 56, 39, 0.08)` — reserved for hero containers (`.home-hero`).
  - `--shadow-card`: `0 8px 24px rgba(74, 56, 39, 0.06)` — standard panels, cards, and workspaces.
  - Warm shadow tint (`rgba(74, 56, 39, ...)`) keeps elevation earthy; never use pure black `#000` shadows on light paper.
- **Border Radius Scale:**
  - `0px`: Editorial panels, hero blocks, metric cards, source cards, stat strips, and filter sidebars.
  - `5px–8px`: Compact chips, keyboard hints (`kbd`), segmented tabs, inline inputs, and annotation tags.
  - `10px–12px`: Buttons (`.primary-button`, `.secondary-button`), search fields, icon buttons, brand chip, and nav items.
  - `999px` / `50%`: `StatusBadge`, `.source-pill`, `.workspace-chip`, avatars, and status dots.

### 3.5 Motion & Accessibility

- **Transitions:** `160ms ease` for interactive hover/color/border/lift states (`translateY(-1px)` on primary buttons, `translateY(-2px)` on cards, `translateX(-2px)` on RTL nav hover). `220ms ease` for mobile sidebar drawer slide.
- **Focus Ring:** Universal keyboard focus via `button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible` → `outline: 3px solid rgba(153, 68, 56, 0.35); outline-offset: 3px;`.
- **Reduced Motion:** Global `@media (prefers-reduced-motion: reduce)` collapses scroll behavior, transitions, and animations to `0.01ms`.

---

## 4. Layout Grid & Shell Architecture

### 4.1 App Shell (`apps/web/src/components/AppShell.tsx`)
- **Desktop (`> 960px`):** Fixed right-aligned sidebar (`270px`, frosted glass `rgba(243, 235, 221, 0.78)` with `backdrop-filter: blur(18px)` and `border-inline-start: 1px solid var(--rule)`). Main content (`.main-shell`) occupies `calc(100% - 270px)` with `margin-right: 270px`.
- **Tablet (`<= 960px`):** Sidebar narrows to `230px`; split heroes and 2-column workspaces collapse to single column (`1fr`).
- **Mobile (`<= 700px`):** Sidebar slides off-canvas (`transform: translateX(105%)`, width `min(300px, 84vw)`) behind a dimmed backdrop (`rgba(45, 37, 32, 0.35)`). A fixed `64px` `.mobile-topbar` (`rgba(233, 223, 201, 0.92)`, `blur(18px)`) and `36×36px` `.mobile-menu-button` take over.
- **Standalone Routes:** `/login` and `/invitation/$token` bypass the shell chrome and render centered on `--canvas` inside a framed `1px` viewport border (`.auth-page`).

### 4.2 Page Container (`.page-stack`)
- `width: min(100%, 1500px); margin: 0 auto;`
- Padding: `35px 48px 70px` (desktop) → `35px 31px 70px` (`<= 1180px`) → `26px 18px 50px` (`<= 700px`).

---

## 5. Anatomy of the Signature Pages

These two pages carry the core visual taste of Dawha and should be used as the reference templates for new digital products.

### 5.1 Landing Page (`/`, `apps/web/src/routes/index.tsx`)

The landing page establishes an **alternating light/dark editorial cadence** that guides a researcher from orientation to deep inspection:

1. **Header (`TopBar`):** Date eyebrow in mono/muted, Kufi greeting H1, 1-line description on the right; global search (`224px` with `⌘ K` hint), filter icon, notification bell, dark-ink quick action (`.topbar-action`), and clay avatar on the left.
2. **Honest Status Banner (Conditional):**
   - `.demo-banner`: Warm sand-tinted bar (`border-inline-start: 4px solid var(--clay)`) when showing illustrative data.
   - `.dashboard-unavailable`: Paper card (`border-inline-start: 4px solid var(--red)`) with circular `؟` mark when live data fails—never silently falling back to fake numbers.
3. **Editorial Split Hero (`.home-hero`):**
   - `1.03fr / 0.97fr` 2-column grid (`min-height: 390px`, `background: var(--surface)`, `--shadow-soft`).
   - **Copy Side (`.hero-copy`):** Red `.hero-kicker` prefixed by a `28×1px` red hairline rule; oversized Kufi headline with second line emphasized in `--red` (`<em>`); muted `14px` narrative (`line-height: 2`); large primary + secondary button pair; olive checkmark footnote.
   - **Visual Stage (`.hero-visual`):** Dark `--ink` canvas framed by oversized faint circular arcs (`::before`, `::after`), a mono header (`دفتر بحث / ٠١`) with a glowing sand status dot, a centered orbital diagram (two rotated elliptical rings around a `72px` circular `؟` core + 4 floating dark-glass `.visual-annotation` tags for Source, Claim, Tree, Question), and a hairline-separated bottom maxim bar.
4. **4-Column Metric Strip (`.metrics-grid`):**
   - 4 equal `.metric-card` tiles (`gap: 10px`, `margin-bottom: 54px`).
   - First card uses `.metric-card-featured` (subtle red wash `rgba(153, 68, 56, 0.07)` and `rgba(153, 68, 56, 0.42)` border).
   - Each tile shows label + Arabic-Indic mono index (`٠١–٠٤`), `30px` mono figure colored by epistemic tone (`--red`, `--clay`, `--olive`), and detail + `↗` sparkline glyph.
5. **Asymmetric Primary Grid (`.home-grid-primary` — `1.42fr / 0.78fr`):**
   - **Activity Feed (`.activity-panel`):** Light paper panel with `SectionHeading` and hairline-divided `.activity-row` items, each prefixed by a `28×28px` tinted glyph tile (`؟` red, `↗` clay, `⌁` olive), compact `StatusBadge`, timestamp, and source count.
   - **Methodology Stack (`.layer-stack-panel`):** Full dark `--ink` contrast card listing the 4 epistemic layers with `28×28px` tinted mono index badges (`٠١–٠٤`) and a sand-colored bottom `.panel-link`.
6. **Open Questions Strip (`.questions-preview`):** 3-column grid of interactive `.question-preview-row` cards that lift (`translateY(-2px)`) and shift border to `--clay` on hover.
7. **Interactive Tree Preview (`TreeWorkspace`):** Framed paper workspace (`padding: 30px`) with a `1.42fr / 0.58fr` split: a `28px` architectural `.graph-grid-lines` canvas hosting interactive `.graph-node` cards and dashed SVG edges alongside a summary card and a soft red-tinted unresolved-relations note.
8. **Full-Bleed Atlas Preview (`MapPreview`):** `0.68fr / 1.32fr` split pairing a dark `--ink` narrative column (with sand eyebrow and stats) against a parchment `#DED1B9` schematic map canvas (`.map-paper-grid`, SVG polygons/migration paths, and epistemic markers).
9. **Warm Clay Invitation Banner (`.research-invite`):** High-impact `--clay` (`#B66F4D`) banner with concentric faint circular rings (`.research-invite-pattern`), dark `--ink` primary CTA, warm-white text link, and a translucent dark-tinted 3-row stats box.
10. **Archival Footer (`.site-footer`):** Top `1px solid var(--rule)`, dark square `25×25px` mark (`د`) + brand name, single-sentence ethos, and 3 muted links.

### 5.2 Sources Page (`/sources` & `/sources/$sourceId`, `apps/web/src/routes/sources.tsx`)

The Sources page is the **archetype for Dawha’s archival catalog and structured record management**:

1. **Workspace Navigation (`.workbench-tabs`):**
   - Horizontal underline tabs (`min-height: 48px`, `gap: 28px`, `border-bottom: 1px solid var(--rule)`).
   - Active tab highlights in `--red` with a `2px` bottom rule and tabular count badges (Library, Processing Queue, Licenses & Hygiene, Dependency Network).
2. **Editorial Split Hero (`.source-library-hero`):**
   - `1.1fr / 0.9fr` split (`min-height: 285px`, `background: var(--surface)`, `--shadow-card`).
   - **Copy Side (`.source-library-copy`):** Eyebrow, Kufi headline with `--red` `<em>` emphasis, concise archival principle, primary `+ مصدر جديد` button, secondary `استيراد مشجر` link, and olive saved-source counter.
   - **Stacked Folio Visual (`.source-stack-visual`):** Dark `--ink` canvas with decorative circular arcs and **three layered, rotated paper sheets** (`.source-sheet-back` `#CDBFA9` at `25deg`, `.source-sheet-middle` `#EADFC9` at `-3deg`, `.source-sheet-front` `#F3EBDD` at `12deg` with hard offset shadow `10px 13px 0 rgba(0,0,0,0.12)`). The front sheet displays a red mono kicker, Kufi title, and CSS-drawn hairline text bars (`box-shadow` trick).
3. **Interactive Health Strip (`.source-stats-row`):**
   - Seamless single-row bar (`border: 1px solid var(--rule)`, `background: rgba(243, 235, 221, 0.44)`) divided by vertical hairlines (`border-inline-end`).
   - Each `.source-stat-cell` is a clickable filter button (`strong` in `23px` mono + `9px` muted label) that highlights with a soft red wash (`rgba(153, 68, 56, 0.06)`) and `--red` figure when active. Ends with a centered `StatusBadge` (`المصدر لا يصبح حقيقة تلقائياً`).
4. **Catalog Workspace (`.source-library-section`):**
   - **Toolbar (`.source-library-toolbar`):** Inline `.library-search` (`280px`), segmented `.source-type-tabs` preset bar (`border-radius: 9px`, active button elevated on `--surface`), and `.source-sort-select` pushed to the inline-end.
   - **Faceted Layout (`.source-library-layout` — `190px / 1fr`):**
     - **Filter Aside (`.source-filter-aside`):** Vertical `border-inline-end: 1px solid var(--rule)`, Kufi subheadings (`14px`), `.aside-check` radio/checkbox rows (`accent-color: var(--red)`) with right-aligned mono counts, separated by `1px` `.aside-rule` dividers.
     - **Editorial Source Cards (`.source-editorial-card` / `.source-card`):**
       - Top row: `30×30px` olive-tinted icon tile (`.source-type-icon`), mono type/year kicker paired with visibility/archive `.source-pill`s, clickable title, and `·`-separated bibliographic metadata line.
       - Middle: Optional verbatim citation in a `<blockquote>` with `border-right: 2px solid var(--sand)`.
       - Footer: Separated by `1px solid var(--rule)`. Left/start side holds signal pills (license OK/warning, disputed dependency `StatusBadge`, processing status, pending review count, and resource counts); end side holds `.inline-link` jump targets (Chart, Map, Manage Source).
5. **Principle Callout (`.source-principles`):** Olive-tinted (`rgba(116, 113, 83, 0.08)`) horizontal banner with a `38×38px` solid `--olive` icon badge, editorial reminder, and inline link to `/research`.
6. **Source Detail Workspace (`/sources/$sourceId`, `SourceDetailWorkspace.tsx`):**
   - Unified `.source-detail-header` combining breadcrumb, action bar (Copy Citation, Edit, Open Chart/Map), title + bibliographic subtitle, status pill cluster, and 5-tab `.source-detail-tabs`.
   - `.source-overview-grid` (`repeat(auto-fit, minmax(320px, 1fr))`) housing `.source-card-panel` cards with dashed-divider `<dl className="source-meta-dl">` (`140px / 1fr`), 4-column `.source-usage-counters` on `--white-warm`, and safe archive/delete governance controls (`.source-danger-button`, `.source-blocking-box`).

---

## 6. Reusable UI Component Catalog

### 6.1 Navigation & Chrome
| Component / Class | Source | Usage & Variants |
| :--- | :--- | :--- |
| `AppShell` (`.sidebar`, `.main-shell`) | `components/AppShell.tsx` | Persistent RTL navigation with grouped `.sidebar-group` sections, `.workspace-chip` (olive dot), `.layer-note` tip card, and `.sidebar-bottom` actions. |
| `.nav-link` / `.nav-link-active` | `styles.css` | `43px` min-height, `11px` radius. Active state uses `--ink` fill, `--surface` text, and a `3×22px` `--red` indicator bar pinned to the right edge (`::before`). |
| `TopBar` (`.page-header`) | `components/TopBar.tsx` | Standard page header with `eyebrow`, `title` (H1), `description`, `.global-search` (`kbd` shortcut), `.icon-button`s, `.topbar-action`, and `.avatar`. |
| `.workbench-tabs` | `styles.css` | Primary in-page view switcher (48px height, `2px` `--red` underline, tabular count `<span>`). |
| `SectionHeading` | `components/SectionHeading.tsx` | Eyebrow + H2 + optional description + optional right-aligned `.text-button` with `←` arrow. |

### 6.2 Actions & Buttons
| Class | Height / Radius | Styling | Usage |
| :--- | :--- | :--- | :--- |
| `.primary-button` | `40px` / `10px` | `--red` fill, `--white-warm` text, soft red shadow; hover `--red-deep` + `translateY(-1px)`. | Primary CTA per section (max 1 per visual cluster). |
| `.primary-button-large` | `47px` / `12px` | `12px` font, `19px` horizontal padding. | Hero & invitation banner primary CTAs. |
| `.secondary-button` | `40px` / `10px` | `1px solid var(--rule)`, translucent `--surface`, `--muted` text; hover `--clay` border + `--ink` text. | Secondary actions, cancel, filters, export/import. |
| `.secondary-button-large` | `47px` / `12px` | `18px` horizontal padding. | Hero secondary CTAs. |
| `.text-button` / `.inline-link` | Auto / `0` | Transparent, `--red` text, `6px` icon gap; hover `--red-deep`. | Card footers, section actions, filter resets. |
| `.icon-button` / `.mini-icon-button` | `40px` (`10px`) / `27px` (`7px`) | Square grid-centered icon button with `--rule` border. | Toolbar actions, modal close, canvas zoom. |
| `.source-danger-button` / `.source-danger-solid` | Inherits button | `--red-deep` text/border (outline) or solid `--red-deep` fill. | Destructive actions (delete confirmation). |

### 6.3 Badges, Pills & Chips
| Component / Class | Source | Usage |
| :--- | :--- | :--- |
| `StatusBadge` (`.status-badge`) | `components/StatusBadge.tsx` | Epistemic pill (`24px` height, `20px` when `compact`) with icon + label across 6 epistemic tones. |
| `.source-pill` | `styles.css` | Compact `9.5px` pill (`padding: 2px 7px`, `999px` radius) with `.source-pill-ok` (olive), `.source-pill-warn` (red), and `.source-pill-muted`. |
| `TriageLaneBadge` | `components/TriageLaneBadge.tsx` | Review-queue lane pill with colored status dot (`auto_verified`, `quick_confirm`, `manual_review`). |
| `.filter-chip` | `styles.css` | Toggleable `25px` pill with `.filter-chip-active` (red border/tint) and optional `.filter-chip-dot`. |
| `.workspace-chip` | `styles.css` | Rounded status pill with `6px` `--olive` indicator dot (`::before`). |

### 6.4 Cards, Data Display & Form Controls
| Pattern / Class | Structure & Specs |
| :--- | :--- |
| `.panel` / `.source-card-panel` | `1px solid var(--rule)`, `rgba(243, 235, 221, 0.62)`, `--shadow-card`, `padding: 18px–29px`. |
| `.metric-card` | `min-height: 126px`, `1px solid var(--rule)`, `rgba(243, 235, 221, 0.46)`, mono index + `30px` figure + sparkline. |
| `.source-card` / `.source-editorial-card` | Vertical flex card (`padding: 15px`), icon tile + kicker + title + metadata + sand-bordered `blockquote` + hairline footer. |
| `.source-meta-dl` | Key-value bibliographic list (`140px / 1fr` grid) separated by `1px dashed rgba(60, 48, 36, 0.14)`. |
| `.library-search` / `.global-search` | `38px–40px` bordered flex input container with leading `Search` icon and optional `kbd`. |
| `.source-type-tabs` | Segmented control track (`3px` padding, `9px` radius, `rgba(233, 223, 201, 0.38)`) with `--surface` active tab. |
| `.composer-label` | Vertical stacked form field (`gap: 6px`, `10px` muted label, `39px` min-height input/select on `--surface`). |
| `.empty-search` / `.tree-load-state` | Centered dashed-border (`1px dashed var(--rule)`) empty state with icon, bold `--ink` heading, and muted guidance. |

---

## 7. Scaling Playbook (Building Consistent Products)

### 7.1 Starter Token Block
Copy this base block into any new Dawha companion app or micro-frontend:

```css
:root {
  --canvas: #e9dfc9;
  --surface: #f3ebdd;
  --surface-deep: #eadfc9;
  --white-warm: #fbf5e9;
  --ink: #2d2520;
  --muted: #6e6257;
  --disabled: #aaa091;
  --rule: #cdbfa9;
  --red: #994438;
  --red-deep: #7e332c;
  --clay: #b66f4d;
  --olive: #747153;
  --sand: #c79d62;
  --shadow-soft: 0 18px 45px rgba(74, 56, 39, 0.08);
  --shadow-card: 0 8px 24px rgba(74, 56, 39, 0.06);
}
```

### 7.2 Page Composition Blueprint
When designing a new top-level Dawha surface, follow this proven vertical rhythm:
1. **`TopBar`** with contextual Arabic eyebrow, Kufi H1, and 1-sentence purpose.
2. **Optional `.workbench-tabs`** when the destination has 2–4 peer views.
3. **Editorial Split Hero (`1.05fr / 0.95fr`)** pairing warm paper copy (red `<em>` emphasis + 1 primary CTA) with a dark `--ink` schematic visual stage.
4. **Hairline Metric / Health Strip** (`.metrics-grid` or `.source-stats-row`) using tabular mono figures and interactive filtering where possible.
5. **Primary Workspace Panel** (`.panel` or `.source-library-section`) with toolbar, `190px–270px` facet/inspector rail, and sharp-bordered editorial cards.
6. **Grounded Closing Band** (`.source-principles` in olive tint for archival/utility pages, or `.research-invite` in `--clay` for discovery/landing pages).

### 7.3 Do & Don’t Rules
- **Do** keep cards sharp (`0px`) and interactive controls rounded (`8px–12px`) so content containers and clickable controls are instantly distinguishable.
- **Do** anchor long paper pages with at least one `--ink` (`#2D2520`) block to maintain editorial contrast and visual pacing.
- **Do** pair every status color with an icon, glyph, or border pattern (solid vs. dashed vs. hollow) for grayscale and accessibility resilience.
- **Do** use CSS logical properties (`inline-start`, `inline-end`, `margin-block`) for all spacing and borders so RTL layouts never break.
- **Don’t** introduce cool SaaS grays (`#F8FAFC`, `#64748B`), pure `#FFFFFF` page backgrounds, or generic blue primary buttons (`#2563EB`) outside isolated semantic triage pills.
- **Don’t** place the rust `BrandMark` on a dark background without its `--white-warm` paper chip.
- **Don’t** hide backend failures behind unlabelled demo data; always render `.demo-banner` or `.dashboard-unavailable`.

### 7.4 Known System Hygiene Notes (For Future Refactoring)
- **Standardize `--green` → `--olive`:** Several legacy panels in `styles.css` reference `var(--green)`, which is not declared in `:root`. New components should use `var(--olive)` (`#747153`)—or declare `--green: #386f56;` explicitly in `:root` if a distinct confirmation green is desired.
- **`SectionHeading` Prop Alignment:** `SectionHeading.tsx` currently accepts `description?: string` and `action?: string`, while `sources.tsx` passes `subtitle` and a ReactNode `action`. Harmonize `SectionHeadingProps` to accept `description?: string` and `action?: ReactNode` before extracting a shared UI package.
- **Modularize `styles.css`:** `apps/web/src/styles.css` is currently ~21.8k lines. When scaling across multiple products, split it into `tokens.css`, `shell.css`, `primitives.css`, and per-feature stylesheets (or extract the core primitives into a shared `@dawha/ui` package).
