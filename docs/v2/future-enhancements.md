# Ingress Shard Map V2: Potential Future Enhancements

This document tracks technical improvements, feature backlog items, and architectural enhancements identified during the V2 migration that are beyond the immediate scope of the initial re-platforming onto `@ingress-shards/ingress-events-core`.

---

## 1. Data Pipeline & Domain Modeling

### Recursive Portals Ingestion & Processing
- **Context**: Ingress event mechanics can include "recursive portals" (portals with recurring shard cycles or special anomalous wave rules). 
- **Current State**: `DataFiles.ts` defines `recursivePortals` metadata (`importPattern: /^recursive-portals.*\.json$/i`) and `Portal.ts` declares `RecursiveHistoryEntry` (`type: "recursive"`). However, Core does not yet possess a dedicated `RecursivePortalsAdapter` in `src/pipeline/adapters/`.
- **Target Enhancement**:
  - Implement `RecursivePortalsAdapter` in Core with full unit test coverage.
  - Wire the adapter into `DataIngestionPipeline` to merge recursive portal telemetry into the unified portal history.
  - Update pre-processor loaders and UI map renderers to display recursive status or custom portal ornaments.

---

## 2. Custom Season & User Experience

### Custom Season & SiteState JSON Import (`v2.1+`)
- **Context**: Legacy custom upload (`custom-file-handler.js`, `json-parser-worker.js`, and the `CUSTOM_SEASON_ID` stub) was removed in V2.0 (`Phase 5i`) so the Zero-JS cutover could finish cleanly without porting ad-hoc fragment clustering.
- **Target Enhancement (`v2.1+`)**:
  - Support direct import of canonical Core `SiteState` JSON exports (e.g., exported from `iitc-plugin-site-observer`) alongside multi-file raw observation batch ingestion via Core's `DataIngestionPipeline` in a typed TypeScript worker/service.
  - Dynamically register uploaded season metadata, geocodes, and timeline blueprints into `ConfigRegistry` via `registerSite(siteConfig: SiteConfig)` with URL- and HTML-attribute-safe `siteId` slugification.
  - Enable local export of synthesized `SiteState` JSON directly from the map UI.

---

## 3. Map Rendering & Display

### Theming Engine (`light` / `dark` / `system`) & Base-Map Curation / Auto-Sync
- **Context**: Deferred from initial V2 cut (`Phase 5b-3`) to keep `v2.0.0` focused on Core integration. Currently the map defaults to *CartoDB Dark Matter* with hardcoded light/dark styles in `src/assets/main.css` and Core `tokens.css` / `display.css`.
- **Target Enhancement (`v2.1+`)**:
  - Add dark-default surface tokens and `:root[data-theme="light"]` overrides in Core `tokens.css` (plus `--bg-header` in `display.css`) and review Core `src/visuals/Colors.ts` alongside `tokens.css`.
  - Add `theme: "light" | "dark" | "system"` (default `"system"`) to `MapState` with `subscribeTheme` and independent `localStorage` persistence (`ingress-shards-map:theme:v1`).
  - Add `ThemeManager` (`src/ui/ThemeManager.ts`) resolving `"system"` via `matchMedia` and toggling `data-theme` on `document.documentElement`.
  - Review and curate base-map layers (evaluating softer dark/light alternatives to stark *CartoDB Dark Matter*) and auto-swap the default base map when resolved theme changes unless a manual `baseLayer` override is set.
  - Refactor hardcoded colors in `src/assets/main.css` (details panel, elevation legend, Leaflet controls/tooltips/popups) to consume semantic CSS tokens.

### Consolidated Map Controls / Settings Menu & Theme Switcher
- **Context**: Deferred from initial V2 cut (`old Phase 5e`). Map corners currently hold separate Leaflet layer/wave controls, elevation legend, and GitHub ribbon.
- **Target Enhancement (`v2.1+`)**:
  - Design and implement a consolidated settings/hamburger menu absorbing base maps, overlays, theme switcher (`System` / `Dark` / `Light`), and GitHub/about link to declutter map corners on desktop and mobile.

### Contextual Map Legend (Season & Site Views)
- **Context**: Beyond the existing `ElevationLegend`, the map does not currently explain site pin colours/radar states on the season map or portal/target/shard/link symbology inside site views.
- **Target Enhancement (`v2.1+`)**:
  - Add a compact, collapsible context-aware legend (standalone control or integrated into the Consolidated Map Controls menu) reusing Core visual tokens and SVG templates (`renderSiteMarker`, `renderOrnamentIcon`, `renderTargetOrnament`).
  - **Season view key:** Outcome pin colours (`RES` win, `ENL` win, `Tie`, unscored/neutral orange) and phase/radar indicators (`Active`, `Discovery`, `No Data`).
  - **Site view key:** Ornamented portals, faction target portals, shard icons, faction link paths (including bidirectional/dashed), and random idle teleports.

### Season / Anomaly Badges in Details Panel Header
- **Context**: Currently the `DetailsPanel` header shows a country flag on site views and plain text on season views. Displaying the official Ingress season/anomaly badge artwork in the panel header would give seasons and anomaly sites stronger visual identity.
- **Target Enhancement (`v2.1+`)**:
  - Investigate sourcing, sizing, and asset ownership (Map repo vs. Core visuals) for season/anomaly badges.
  - Render the matching badge in the `DetailsPanel` header on season and/or site views without breaking compact mobile layout or collapse animation.

### Deferred / Faded Portal Rendering During Site Zoom Transitions
- **Context**: When zooming from the season view into a specific site, portal markers (blue/green/orange) appear immediately while the map is still flying/zooming in, which looks cluttered during the transition.
- **Target Enhancement (`v2.1+`)**:
  - Defer mounting or keep site portal/shard panes hidden until Leaflet's zoom/pan transition finishes (`moveend` / `zoomend`), then fade them in cleanly once the map reaches its final zoomed view.

### Optional UI Templating Library (`lit-html`) Evaluation
- **Context**: Deferred from initial V2 cut (`Phase 5c`), where framework-free TypeScript aligns naturally with Core's pure HTML renderers and `TooltipHost`.
- **Target Enhancement (`v2.1+`)**:
  - Revisit `lit-html` only if stateful interactive features (such as step-by-step event replay) introduce complex reactive DOM updates.

### Event Step-by-Step Replay with Keyboard Shortcuts
- **Context**: Currently, the map renders all jumps, paths, and targets statically for the active site view without an interactive playback mechanism.
- **Target Enhancement**:
  - Allow step-by-step replay of event progression across jump windows, waves, and shard movements.
  - Support keyboard shortcuts (e.g., Left/Right arrows to step backward/forward, Space to pause/resume playback, Home/End to jump to start/finish).
  - Synchronize map entity states (active links, current shard positions, portal targets) dynamically with the active playback step.

### Enhanced Mobile UX
- **Context**: The current map viewer is primarily desktop-oriented; small screen viewports and touch devices can experience crowded overlays and difficult navigation.
- **Target Enhancement**:
  - Deliver a responsive mobile experience with touch-optimized tap targets, collapsible controls, and streamlined drawer / bottom sheet panels for event information.
  - Improve gesture responsiveness and touch panning/zooming on mobile devices.

### Single Active Tooltip on Mobile (Tap Only)
- **Context**: Hover-triggered tooltips do not map cleanly to touch screens, often leading to persistent, overlapping tooltips that occlude portals and shard paths.
- **Target Enhancement**:
  - Restrict mobile tooltip display to explicit tap actions only (no simulated hover).
  - Ensure only one tooltip is visible at a time on mobile devices, automatically dismissing the active tooltip when tapping elsewhere on the map or selecting a different entity.

### Internationalization (i18n) & Localization
- **Context**: Map UI controls, status indicators, scoring tables, tooltips, and faction labels are currently hardcoded in English.
- **Target Enhancement**:
  - Implement a lightweight i18n layer / locale string catalog.
  - Provide translated UI strings for major Ingress player languages (e.g., Japanese, German, Spanish, French).
  - Format dates, times, and numbers according to user locale preferences via `Intl` and `temporal-polyfill`.

---

## 4. Verification & Testing

### (Exploratory) Automated Visual Regression Suite
- **Context**: Unit tests and schema validation verify data integrity and build outputs, but do not verify visual layout regressions across rendering layers.
- **Target Enhancement**:
  - Investigate headless browser visual testing (e.g., Playwright) to capture baseline screenshots of sample archetype sites across historical seasons (`2024-erasedmem` through `2026-cygnus`) to catch unintended layout, layer, or CSS regressions during large UI refactors.

---

## 5. Tooling & Linting Alignment

### ESLint & Unicorn Alignment with Sibling Repositories
- **Context**: `ingress-events-core` and `iitc-plugin-site-observer` use `eslint-plugin-unicorn` alongside TypeScript-ESLint, disabling post-ES2022 rules (`unicorn/no-array-sort` and `unicorn/prefer-iterator-to-array`) for ES2022 compatibility. In `ingress-shards.github.io`, the project currently uses standard `@eslint/js` and `typescript-eslint` without Unicorn to prevent imposing 300+ stylistic and non-deterministic violations across legacy JavaScript modules in `src/js/`.
- **Target Enhancement**:
  - Once legacy modules under `src/js/` are refactored or migrated to modern TypeScript in future V2 iterations, install `eslint-plugin-unicorn`.
  - Align `eslint.config.js` with the sibling repositories:
    - Enforce `unicorn/filename-case: ["error", { case: "kebabCase" }]` (matching Rule 6.B).
    - Disable post-ES2022 rules (`unicorn/no-array-sort`, `unicorn/prefer-iterator-to-array`) consistent with the ES2022 target.
    - Curate or tune Unicorn rules to avoid disruptive changes to established project patterns.

### Package Manager Migration: NPM to Yarn Berry (Yarn 4)
- **Context**: `ingress-shards.github.io` currently uses NPM (`package-lock.json`), whereas sibling repositories (`ingress-events-core` and `iitc-plugin-site-observer`) and the umbrella workspace root use Yarn Berry (v4) with the `node-modules` linker (`nodeLinker: node-modules`). This creates divergence in workspace tooling, script execution (`npm --prefix` vs `yarn --cwd`), and local/CI dependency resolution.
- **Target Enhancement**:
  - Migrate package management from NPM to Yarn Berry (v4), standardizing toolchain alignment across all three repositories.
  - Standardize workspace-level dispatch commands to `yarn --cwd ingress-shards.github.io <command>`.
  - Replace `package-lock.json` with `yarn.lock` and configure `.yarnrc.yml` with `nodeLinker: node-modules`.
  - Update GitHub Actions CI workflows (`.github/workflows/release.yml`) to use Corepack and Yarn Berry.

---

## 6. Sibling Plugin Improvements (`iitc-plugin-site-observer`)

### Plugin UI Component Refactor
- **Context**: Deferred from V2 (`old Phase 6`) so `iitc-plugin-site-observer` can release Core alignment immediately after Core `v1.0.0` without blocking on an internal UI rewrite.
- **Target Enhancement (`v2.1+`)**:
  - Decompose oversized components (e.g., `SiteTableComponent` >300 lines) and separate phase/status view-model logic from HTML template rendering and jQuery DOM wiring.
  - Review sibling UI components (`ToolsMenuComponent`, `ObserverView`, and UI hosts/controls) for structural and lifecycle improvements (auditing DOM state attributes like `data-actual-shards`/`data-has-ornaments` and cleaning up `window` listeners on `ObserverView` unmount).
  - Align rendering, state handling, and shared Core display usage with patterns established in Map Phase 5.
