# Ingress Shard Map V2 Migration Plan

## 1. Overview & Objectives

Version 2 of the Ingress Shard Map re-platforms the project to consume [`@ingress-shards/ingress-events-core`](https://github.com/ingress-shards/ingress-events-core) as an external dependency and progressively adopts **TypeScript** to achieve end-to-end type safety across the entire ecosystem.

### Core Goals:
- **Single Source of Truth**: Eliminate duplicated event mechanics, blueprints, scoring logic, and configuration between the shard map and IITC plugin.
- **Mature Data Pipeline**: Replace the legacy 33 KB monolithic `data-processor.js` with Core's unit-tested processors (`DataIngestionPipeline`, `SiteStateMerger`, `DefaultPortalMergeStrategy`, `ShardJumpWindowBuilder`, `ShardPathBuilder`).
- **End-to-End TypeScript Alignment**: Transition the Map application to TypeScript incrementally, consuming Core's strict domain models (`SiteConfig`, `EventTimeline`, `SeasonConfig`, `SiteState`) with zero runtime shape ambiguity.
- **Semantic Parity**: Ensure that all historical events continue to produce identical scoring, statistics, portal counts, and jump paths.
- **Controlled Rollout**: Use an integration branch model to prevent breaking `main` or premature `semantic-release` triggers.

---

## 2. Git Branching & Release Strategy

Because `main` automatically publishes releases via `semantic-release` and deploys immediately to GitHub Pages, all multi-phase breaking changes occur on an integration branch.

```
main (v1.42.x) ──┬────────────────────────────────────────────┬──> v2.0.0 (Release)
                 │                                            │
                 └── feat/v2-core-integration ────────────────┘
                         ▲                ▲
                         │ (PR)           │ (PR)
                     feat/v2-plumbing  feat/v2-pipeline
```

### Strategy Rules:
1. **Integration Branch (`feat/v2-core-integration`)**:
   - Created from `main`.
   - Sub-task branches PR into `feat/v2-core-integration`.
   - CI validates builds without publishing npm packages or triggering GitHub Pages deployments.
2. **Parallel Maintenance**:
   - Urgent bug fixes for V1 continue to branch from and merge into `main` (triggering standard `v1.42.x` patch releases).
   - `main` is periodically merged/rebased into `feat/v2-core-integration`.
3. **The V2 Release Handshake**:
   - When all phases pass full validation and semantic parity tests, a single PR is opened from `feat/v2-core-integration` into `main`.
   - The squash/merge commit message includes:
     ```text
     feat: integrate ingress-events-core architecture for version 2

     BREAKING CHANGE: Migrates data pipeline, domain models, and codebase to TypeScript and @ingress-shards/ingress-events-core.
     ```
   - `semantic-release` automatically tags `v2.0.0`.

---

## 3. Incremental TypeScript Adoption Strategy

To maintain development velocity and avoid throwaway work, TypeScript is adopted **incrementally** across the phases:

```
[Phase 1-2: Setup & TS] ──> [Phase 3: Pipeline] ──> [Phase 4: Utilities] ──> [Phase 4a: Glue in TS] ──> [Phase 5a-5j: Core Contracts, Layers & Cutover] ──> [Phase 6-7: Parity & Release]
 feat/v2-core-integration    process-season-data.ts  Prune math/constants     index, router, map,        5a: Core Elevation (Tooltips/Date)                   verify-v1-v2-parity.ts
 EventConfig, SeasonDataStore Prune data-processor.js  (date-helpers -> 5i)     events, controller in TS   5b-1..2: Leaf Utils & Elevation                      Core v1.0.0 → Plugin → Map v2.0.0
                                                                                                         5c: DetailsPanel & Core ScoringTable
                                                                                                         5d–5e: Core Scoring & Phase/Status Badges
                                                                                                         5f–5h: SeasonLayer, Ornament Toggle & Site/Wave Layers
                                                                                                         5i–5j: Zero-JS Cutover & Core Pre-v1.0.0 Schema
```

> **Scope Trim Note:** Formerly planned Phase 5b-3 (Theming & Base-Layer Sync), old Phase 5e (Consolidated Hamburger Controls Menu), **Custom Upload / Custom Season** (replacing the legacy JS worker with a clean `SiteState`-JSON import in `v2.1+`), `lit-html` evaluation, and the IITC Plugin UI component refactor are deferred to post-V2 (`v2.1+`) in [Potential Future Enhancements](./future-enhancements.md) so `v2.0.0` stays focused on Core integration and TypeScript cutover.

1. **Phase 1 (Setup & Branching):**
   - Create long-lived integration branch `feat/v2-core-integration` from `main`, configure `.npmrc`, and align `@ingress-shards/ingress-events-core` and `temporal-polyfill` across sibling repositories.
2. **Phase 2 (Configuration, Toolchain & TypeScript Setup):**
   - Install `typescript` (^5.9.3), `ts-loader`, `@types/node`.
   - Add `tsconfig.json` with `"allowJs": true`, `"checkJs": false`, `"strict": true`, and `"moduleResolution": "bundler"`.
   - Configure `webpack.common.js` with `ts-loader` and `.ts` extension resolution / extension aliases.
   - Author new/migrated configuration and data store layers in TypeScript directly under `src/<domain>/` (`src/config/EventConfig.ts`, `src/data/SeasonDataStore.ts`).
   - Legacy JavaScript files (`data-processor.js`, `site-renderer.js`, etc.) remain in `src/js/` undisturbed.
3. **Phase 3 (Offline Data Pipeline & Pre-processor Migration):**
   - Install `tsx` devDependency for direct, zero-build execution of TypeScript CLI scripts.
   - Author offline pipeline in TypeScript (`scripts/process-season-data.ts`).
   - Relocate offline logic out of `src/js/` into Core's domain pipeline (`DataIngestionPipeline`, `SiteStateAnalyser`).
   - Implement deterministic chronological file staging (ornaments → target portals → timestamped shard jumps) with in-memory accumulator writeback per season to prevent overriding site states or losing historical telemetry.
   - Execute final comprehensive analysis pass (`SiteStateAnalyser`, `WaveAnalyser`, `LinkScoringEngine`, `SeasonPointsCalculator`, centroids) on the fully accumulated portal graph.
   - Embed validation, anomaly metrics (`invalidActions`, `mismatchedMoves`, `mismatchedScoringJumps`, `extendedJumpWindows`), and jump window durations natively into `SiteState`.
   - Retire legacy CSV reports (`actions-outside-window.csv`, `invalid-shard-sequences.csv`, `link-alignment-mismatches.csv`, `site-statistics.csv`, `validation-summary.json`) and eliminate `scripts/validation/` and transitional adapters.
   - Provide transitional UI bridging in `SeasonDataStore.ts` so existing Leaflet renderers remain fully functional until Phase 5.
   - Completely delete `src/js/data/shard-jumps/` directory (`data-processor.js`, `data-helpers.js`, `data-validator.js`, `data-statistics.js`).
   - Optimize CI release workflow by dropping obsolete `processed-data` and `validation-reports` uploads (retaining Pages deployment).
4. **Phase 4 (Shared Utility & Constants Pruning):**
   - Replace `src/js/shared/math-helpers.js` usages with Core `Geo`.
   - Replace hardcoded palettes and constants in `constants.js` with canonical exports from `@ingress-shards/ingress-events-core` and prune `constants.js`.
   - Replace `event-helpers.js` with direct reads of `siteConfig.timeline.activeDurationMinutes` via `ConfigRegistry`.
   - (`src/js/shared/date-helpers.js` migration/removal is deferred to Phase 5a/5i.)
5. **Phase 4a (Glue & Infrastructure Review & TypeScript Migration):**
   - Add `@types/leaflet` and ambient declarations (`src/types/ambient.d.ts`) for Webpack globals, CSS/asset imports, and untyped Leaflet plugins.
   - Implement typed observable `MapState` (`src/state/MapState.ts`) with independent `localStorage` persistence.
   - Review, improve, and migrate core glue modules (`index.ts`, `Router.ts`, `touchSupport.ts`, `MapManager.ts`, `UIController.ts`) to TypeScript before UI renderer refactoring.
6. **Phase 5 (UI & Display Adaptation, Cutover & Core Cleanup — Lean V2 Slices):**
   - **Phase 5a (Core Display & Tooltip Elevation)**: Elevate framework-agnostic HTML generators for tooltips (portal, link, wave, goal, link rules), scoring tables, and date/countdown helpers into Core (`src/display/` & `src/common/Date.ts`).
   - **Phase 5b-1 (Leaf Utilities, Marker Templates & Panes)**: Standardize Core's `src/visuals/templates/` on `render*` functions (`renderSiteMarker`, `renderExportIcon`, `renderOrnamentIcon`, `renderOrnamentPortal`, `renderTargetOrnament`, `renderFlagIcon`) with zero inline styles, consume them in Map & Plugin, export typed `MAP_PANES` constants, deduplicate Core `visuals.css` marker/radar styles, and delete `ui-formatters.js` & `marker-template.js`.
   - **Phase 5b-2 (Elevation Overlay Refactor)**: Split `elevation.js` & `ElevationOverlay.ts` into `elevationMath.ts`, `elevationRange.ts`, `ElevationLegend.ts`, and `ElevationOverlay.ts`; delegate Terrarium decoding, tile reads, and hillshade intensity to `leaflet-relief`, fix single-fetch DEM sampling, `tileunload` eviction, and official `leaflet-relief` types.
   - **Phase 5c (Details Panel & Core Scoring Views)**: Stay framework-free TS (no `lit-html`), migrate `DetailsPanel.ts` as a typed `L.Control`, wire Core `ScoringTable`, `ShardJumpGrouper`, and interactive popovers directly from `SiteState`, and apply a minimal CSS bridge in `main.css` for Core's `display.css`.
   - **Phase 5d (Core Scoring Analysis & `SiteSummaryTable` Tidy-Up)**: Elevate `SiteScores` into `SiteAnalysis` (`getSiteScore`), split `BaseStatistics` (`telemetry`/`scoring?`) and `Wave.ts` (`windowNumber`), split `ScoringTable` into `SiteSummaryTable` (`SiteScoresTable`/`SiteJumpsTable`), fix `P1` & `W1`, and remove duplicated score aggregation across Core `SiteTooltip`, Map `siteScores.ts`/`seasonDetails.ts`, and Plugin `SiteTableComponent` (5 checkpoints: Core CP1–CP3b → Map CP4 → Plugin CP5).
   - **Phase 5e (Core Site Phase Refinement & Status Badges)**: Refine post-event `calculateSitePhase` (`expected > 0` guard; `actual > 0 && nowMs >= staleMs` → `Complete`), elevate `.site-status-badge` CSS and a shared badge renderer into Core, and replace inline countdown text in Map `siteDetails.ts` with non-`Complete` status badges.
   - **Phase 5f (`SeasonLayer.ts` & `UIController` Season Glue)**: Polish Core `SiteTooltip` (`.faction-*` classes + `escapeHtml` + `calculateSitePhase`), migrate `series-renderer.js` → `SeasonLayer.ts` (owning `subscribeHoveredSite`), and apply light `UIController.ts` cleanup (`W4` `onViewChange` `try/catch` + sequence guard).
   - **Phase 5g (`DetailsPanel` Ornament Toggle & Drop Site Control)**: Convert the `DetailsPanel` ornamented portals indicator (>10 portals) into a visibility toggle button synced via `MapState`, and remove `getSiteControl`, `waveControlPanel`, and `.ingress-wave-control` before migrating `site-renderer.js`.
   - **Phase 5h (`SiteLayer.ts` & `WaveLayer.ts`)**: Polish Core `PortalTooltip` / `PathTooltip` (`.faction-*` classes, `escapeHtml`, wave-scoped `targetFaction`), migrate `site-renderer.js` → `SiteLayer.ts` & `WaveLayer.ts` (with pure motion/dash-array helpers), and delete `site-renderer.js`.
   - **Phase 5i (Remove Custom Upload & Zero-JS Cutover)**: Remove legacy Custom Upload / `CUSTOM_SEASON_ID` branches (eliminating `S2`, `W2`, and the last 3 ESLint `Date` warnings), delete `EventConfig.ts`, legacy `Router.ts` / `SeasonDataStore.ts` shims, and `src/js/`, and set `"allowJs": false` in `tsconfig.json`.
   - **Phase 5j (Core Pre-`v1.0.0` Schema & Deprecated Cleanup)**: Remove deprecated Core aliases (`FactionMetadata`, `FACTIONS`, `FACTION_COLORS`), move `ShardMove.scoredRules` to an in-memory analysis `Map`, update `generate-year-review.ts`, and verify kept persisted `SiteState` attributes across all 10 seasons.
7. **Phase 6 (Semantic Parity Verification & Testing):**
   - Implement `scripts/verify-v1-v2-parity.ts` to verify the 5 Domain Invariants (site/wave scores, portal & target counts, shard paths & moves, jump windows, and site statistics) across all 10 historical seasons (`2024-erasedmem` through `2026-cygnus`) and perform visual spot-checks on Anomaly, Skirmish, Storm, and StandBy archetype sites.
8. **Phase 7 (Cross-Repo Release & Cutover to V2):**
   - Release Core `v1.0.0` (`feat/map-v2-alignment` → `main`), bump Plugin to `^1.0.0` and release, bump Map to `^1.0.0`, drop `tsconfig.json` sibling `paths` override, run final `npm run validate`, merge `feat/v2-core-integration` to `main`, and cut `v2.0.0`.

---

## 4. Phase 5 Display Architecture: Containers vs. Content, Tooltip Unification & Theming

To maintain long-term maintainability and prevent visual or behavioral divergence between the IITC Plugin and the Shard Map, Phase 5 enforces a strict separation between **Leaflet Container Mechanics** and **Core Content Generation**:

### 4.1 Container Mechanics vs. Content Generation

| Display Concept | Leaflet / Map Application (Where & How it is hosted) | Core Display Module (What renders inside it) |
| :--- | :--- | :--- |
| **Panes** | Z-index viewport stacking contexts (`map.createPane()`): `ornamentPane`, `ornamentFrontPane`, `targetPane`, `shardPane`. | *Pure CSS z-index and pointer-event declarations.* |
| **Controls / Panels** | Viewport-pinned corner chrome (`L.Control`): `DetailsPanel`, `ElevationLegend`. | **`DetailsPanel`**, **`ScoringTable`**, **`ElevationLegend`** content. |
| **Layers** | Geographic lat/lng entities on panes (`L.Marker`, `L.Polyline`, `L.FeatureGroup`). | **`SiteMarker`**, **`ShardMotionPolyline`**, **`TargetOrnament`** SVG/CSS templates. |
| **Tooltips & Popovers** | Anchored overlays (`L.Tooltip`, `L.Popup`, or interactive table cell popovers). | **Unified Tooltip Generators**: Portal telemetry, Link details, Wave summary, Goal breakdown, Link breakdown. |

### 4.2 Tooltip & Popover Unification
Historically, both the IITC Plugin and the Map independently formatted site/portal tooltips, link jump paths, and scoring summaries. In Phase 5, all HTML renderers, DOM resolvers, and the shared floating overlay host are elevated into Core (`src/display/tooltips/`):
- `renderSiteTooltip({ siteConfig, eventTypeLabel, siteState, nowMs })` + `createSiteTooltipResolver`: Active/grace banners, flag, site name, formatted date/countdown, event type, and score or ornament summary.
- `renderPortalTooltip({ portal, shardHistory, ornaments, siteConfig })` + `createPortalTooltipResolver`: Portal title, Intel link, target faction badge, ornament label(s), and chronological shard arrival/departure telemetry.
- `renderPathTooltip({ shardPath, portalA, portalB, portalAId, siteConfig })` + `createPathTooltipResolver`: Endpoints, distance, link timestamps, jump movements with awarded points, and random idle teleports.
- `renderWaveTooltip({ siteConfig, waveNum, waveState })` + `createWaveTooltipResolver`: Jump group action counts, duration (`actualEnd - scheduledStart`), and duration warning thresholds.
- `renderGoalScoringTooltip({ siteConfig, waveState, faction, portals, goalRules })` + `createGoalScoringTooltipResolver`: Target portal breakdown by jump group with scored/unscored counts.
- `renderLinkScoringTooltip({ siteConfig, waveState, faction, linkRules })` + `createLinkScoringTooltipResolver`: Rule-by-rule points breakdown and mismatch tracking.
- `bindTooltips(resolver, root?)` (`TooltipHost.ts` + `TooltipContext.ts`): Delegated `[data-tooltip-type]` hover/click host rendering into a shared `.tooltip-overlay`.

### 4.3 Dark / Light Mode Architecture *(Deferred to `v2.1+`)*
Full `light` / `dark` / `system` theme switching, `ThemeManager`, base-map curation, and base-layer auto-sync are deferred to post-V2 (`v2.1+`) and tracked in [Potential Future Enhancements](./future-enhancements.md). For `v2.0.0`, Phase 5c applies only a minimal CSS bridge in `src/assets/main.css` so Core's `display.css` scoring table and popover tooltips render cleanly inside `DetailsPanel`.

---

## 5. Feature Consolidation Matrix

| Area | V1 Map Implementation | V2 Core Replacement | Notes |
| :--- | :--- | :--- | :--- |
| **Geocoding & Location Cache** | `scripts/geocode.py`, `requirements.txt`, `cache.sqlite` | `@ingress-shards/ingress-events-core/conf/season_geocode.json` | **Completely eliminated in Map.** Geocoding is maintained upstream in Core with CI sqlite cache. Map drops Python toolchain and cache. |
| **Event Timeline & Durations** | Custom minute calculations in `event-helpers.js` | `SiteTimeline.activeDurationMinutes` & `getSiteActiveDurationMinutes()` | Precalculated in Core's `ConfigRegistry`. Direct property read. |
| **Event Configuration** | `conf/event_blueprints.json`, `conf/series_metadata.json` | `ConfigRegistry`, `@ingress-shards/ingress-events-core/conf/*` | Injected `ConfigRegistry` instance (replacing the transitional `src/config/EventConfig.ts` singleton in Phase 5i). Direct typed access. |
| **Data Store & Cache** | `src/js/data/data-store.js` (series-centric) | `src/data/SeasonDataStore.ts` (season-centric) | Typed runtime cache storing `SeasonConfig` and lazily fetching `data/{seasonId}.json`. No legacy aliases. |
| **Data Processing** | `src/js/data/shard-jumps/data-processor.js` | `DataIngestionPipeline`, `SiteStateMerger`, `DefaultPortalMergeStrategy` | Tested portal merging, deduplication, and telemetry adapters. |
| **Scoring Calculations** | Custom logic in `data-processor.js` | `TargetScoringEngine`, `LinkScoringEngine` | Strict adherence to official Anomaly and Skirmish blueprints. |
| **Jump & Path Building** | Custom loops in `data-processor.js` | `ShardJumpWindowBuilder`, `ShardPathBuilder` | Dynamic jump links and target absorption detection. |
| **Date & Time** | `src/js/shared/date-helpers.js` | `common/Date.ts` (functional `temporal-polyfill/fns`) | `formatDuration`, `parseTimestampFromFilename`, `parseZonedDateTime`. |
| **Math & Geo** | `src/js/shared/math-helpers.js` | `common/Geo.ts`, `common/Math.ts` | E6 integer coordinates, `haversineDistance`, centroids, bounding boxes. |
| **Visual Tokens & Styling** | Hardcoded colors in CSS & JS | `visuals/Colors.ts`, `visuals/index.css` | Canonical faction colors, tokens, and CSS variables. |
| **Scoring Table & Tooltips** | `site-renderer.js` (`renderTableScores`) | Core `display/` (`ScoringTable` & breakdown tooltips) | Elevating plugin's `ScoringTableComponent` to Core provides identical rich scoring tables in both siblings. |
| **In-Browser Uploads** | `src/js/ui/custom-file-handler.js` | Removed in V2.0 (`Phase 5i`) | Legacy `custom-file-handler.js`, `json-parser-worker.js`, and `CUSTOM_SEASON_ID` stubs are removed for V2.0; clean `SiteState`-JSON / Core pipeline import deferred to `v2.1+` in [future-enhancements.md](./future-enhancements.md). |

---

## 6. Master Checklist

### Phase 1: Setup & Branching
- [x] Create long-lived integration branch `feat/v2-core-integration` from `main`
- [x] Add `.npmrc` configured for `@ingress-shards` on GitHub Packages
- [x] Centralize local synchronization in `ingress-events-core` (`scripts/sync-to-siblings.js`)
- [x] Install dependency `@ingress-shards/ingress-events-core` (`^0.8.2`)
- [x] Align `temporal-polyfill` to `^1.0.8` across all projects (and move to `peerDependencies` in Core)
- [x] Validate workspace build and scripts run cleanly with new dependency

### Phase 2: Configuration, Toolchain & TypeScript Setup
- [x] Add geocode database cache step to `ingress-events-core/.github/workflows/release.yml`
- [x] Add `activeDurationMinutes` to `SiteTimeline` in Core (`SiteConfig.ts`) and expose `getSiteActiveDurationMinutes` on `ConfigRegistry`
- [x] Stash Denver target portal fix (`data/2026-apollo/target-portals_2026-apollo-denver-co_2026.09.20.00.26.26.json`) for separate `main` patch
- [x] Install `typescript` (^5.9.3), `ts-loader`, `@types/node` and configure `tsconfig.json` with `allowJs: true`
- [x] Update `webpack.common.js` to resolve `.ts` and compile via `ts-loader` with extension aliases
- [x] Remove Python geocoding pipeline (`scripts/geocode.py`, `requirements.txt`, `cache.sqlite`)
- [x] Add fast Node flag asset generator (`scripts/generate-flag-assets.js`) emitting `flag-icons.css` and copying active SVGs
- [x] Mark `gen/series_geocode.json` bridge generation as `@deprecated` in `generate-flag-assets.js`
- [x] Migrate `src/js/data/data-store.js` to `src/data/SeasonDataStore.ts`:
  - Adopt `season` terminology (`cache`, `getSeasonData`, `getAllSeasonIds`, etc.)
  - Streamline as pure telemetry cache with no constructor, no `init()`, and no config dependency
  - Replace `loadSeasonData` with `getSeasonData` returning `Promise<SiteStateMap>` (throwing descriptive error on failure, deduplicating inflight requests)
  - Provide unified cache-first `getSiteData(seasonId, siteId)` (retrieving telemetry if not cached)
  - Completely eliminate backward-compatibility aliases (`loadSeriesData`, etc.)
  - Replace `shardComponents` with `components` (later aligned to `events` / `SeasonEvent` in Core)
- [x] Delete `src/js/shared/event-helpers.js` and call `getConfigRegistry().getSiteActiveDurationMinutes(...)` directly
- [x] Update UI callers ([`ui-controller.js`](file:///c:/Users/Lewis/git/yeggs-github/ingress-shards.github.io/src/js/ui/ui-controller.js), [`series-renderer.js`](file:///c:/Users/Lewis/git/yeggs-github/ingress-shards.github.io/src/js/ui/series-renderer.js), [`site-renderer.js`](file:///c:/Users/Lewis/git/yeggs-github/ingress-shards.github.io/src/js/ui/site-renderer.js), [`custom-file-handler.js`](file:///c:/Users/Lewis/git/yeggs-github/ingress-shards.github.io/src/js/ui/custom-file-handler.js), [`index.js`](file:///c:/Users/Lewis/git/yeggs-github/ingress-shards.github.io/src/js/index.js)) to call `SeasonDataStore` season methods directly
- [x] Update loaders and legacy scripts to use `events` (`SeasonEvent`) instead of `shardComponents`
- [x] Run full `npm run validate` pass

### Phase 3: Offline Data Pipeline & Pre-processor Migration
- [x] Add `tsx` devDependency to `package.json` for running TypeScript CLI scripts
- [x] Streamline data pipeline into `scripts/process-season-data.ts`:
  - Chronological file staging: `ornamented-portals-*` (Stage 1) → `target-portals-*` (Stage 2) → `shard-jump-times-*` (Stage 3, timestamp-sorted)
  - Pre-initialize accumulator `Map<SiteId, SiteState>` from `ConfigRegistry`
  - Ingest and analyze all season sites natively using Core's `DataIngestionPipeline` and `SiteStateAnalyser`, emitting `gen/data/<seasonId>.json` (`Record<SiteId, SiteState>`)
  - Consolidate validation anomalies (`invalidActions`, `mismatchedMoves`, `mismatchedScoringJumps`, `extendedJumpWindows`) directly into `SiteState.analysis.statistics` and `ShardJumpWindow`
  - Permanently retire legacy CSV reports (`actions-outside-window.csv`, `invalid-shard-sequences.csv`, `link-alignment-mismatches.csv`, `site-statistics.csv`, `validation-summary.json`) and delete `scripts/validation/`, standalone loaders, and `conf/series_metadata.json`
- [x] Update `package.json` scripts (`data:process`, `prepare:data`, `validate`) to invoke TypeScript pipeline via `tsx`
- [x] Update `SeasonDataStore.ts` to bridge `SiteState` / `SiteAnalysis` shapes for legacy UI renderers (`site-renderer.js`, `series-renderer.js`) until Phase 5
- [x] Align `json-parser-worker.js` / custom file processing to import Core `DataIngestionPipeline` directly and remove deprecated `getEventConfigRegistry()` alias
- [x] Align semantic domain terminology (`SiteState`, `SiteTelemetry`, `ConfigRegistry`, `HostSite`, `SeasonEvent`) across Core, Plugin, and Map
- [x] Prune `@deprecated` `gen/series_geocode.json` bridge generation from `generate-flag-assets.js`
- [x] Completely delete `src/js/data/shard-jumps/` directory (`data-processor.js`, `data-helpers.js`, `data-validator.js`, `data-statistics.js`)
- [x] Optimize `release.yml`: remove obsolete `processed-data` and `validation-reports` uploads (retaining Pages deployment)
- [x] Run full `npm run validate` pass

### Phase 4: Shared Utility & Constants Pruning
- [x] Replace `src/js/shared/math-helpers.js` usages with Core `Geo`
- [x] Replace hardcoded palettes in `constants.js` with canonical exports from `@ingress-shards/ingress-events-core`
- [x] Replace `event-helpers.js` with direct reads of `siteConfig.timeline.activeDurationMinutes`
- [x] Deprecate/prune `constants.js` once UI renderers reference Core directly

### Phase 4a: Glue & Infrastructure Review & TypeScript Migration
- [x] Add `@types/leaflet` (`devDependency`), create `src/types/ambient.d.ts` (Webpack globals, CSS/asset imports, untyped Leaflet plugins), and update `webpack.common.js` entry to `./src/index.ts`
- [x] Implement typed observable `MapState` (`src/state/MapState.ts`) for view and layer visibility state with independent `localStorage` persistence
- [x] Review, improve, and migrate `src/js/index.js` → `src/index.ts` (explicit composition root wiring `ConfigRegistry`, `SeasonDataStore`, `AppStore`, input tracking, map, UI, and router)
- [x] Review, improve, and migrate `src/js/router.js` → `src/routing/Router.ts` (bind hash & history changes directly to `AppStore`, clean back-navigation detection)
- [x] Review, improve, and migrate `src/js/ui/event-handler.js` → `src/ui/touchSupport.ts` (replace `window.*` touch/timer globals with typed module state, review touch/mouse suppression)
- [x] Review, improve, and migrate `src/js/ui/map/map-manager.js` → `src/ui/map/MapManager.ts` (map/pane initialization, base layers, relief/elevation legend lifecycle)
- [x] Review, improve, and migrate `src/js/ui/ui-controller.js` → `src/ui/UIController.ts` (subscribe to `MapState`, consolidate `displaySiteDetails` / `displayWaveDetails` duplication, layer cleanup, scoped event delegation)
- [x] Run full `npm run validate` pass

### Phase 5a: Core Display & Tooltip Elevation (`ingress-events-core`)
- [x] Review and migrate date & countdown formatting utilities from `src/js/shared/date-helpers.js` into `@ingress-shards/ingress-events-core` (`src/common/Date.ts` / `src/common/Locale.ts`)
- [x] Elevate `ScoringTableComponent` from IITC plugin into `@ingress-shards/ingress-events-core` (`src/display/ScoringTable.ts` & `src/visuals/display.css`)
- [x] Elevate unified tooltip renderers and `TooltipHost` into `@ingress-shards/ingress-events-core` (`src/display/tooltips/`):
  - Site tooltip (`SiteTooltip.ts`)
  - Portal tooltip (`PortalTooltip.ts` — portal title, Intel link, ornament label, shard telemetry history)
  - Path tooltip (`PathTooltip.ts` — link & random teleport origin/destination, distance, timestamps, moves, awarded points)
  - Wave summary (`WaveTooltip.ts`), Goal breakdown (`GoalScoringTooltip.ts`), and Link scoring breakdown (`LinkScoringTooltip.ts`) popover content + shared `TooltipHost.ts` (`bindTooltips`) and `TooltipContext.ts`
- [x] Align jump window duration display (`actualEnd - scheduledStart`) and formatting inside Core tooltips
- [x] Sync/release Core to siblings and verify `iitc-plugin-site-observer` and `ingress-shards.github.io` consume the elevated display exports

### Phase 5b-1: Leaf Utilities, Marker Templates & Panes
- [x] Elevate `renderFlagIcon(countryCode?)` into `ingress-events-core` (`src/visuals/templates/FlagIcon.ts`), adopt in `SiteTooltip.ts`, and delete `src/js/ui/ui-formatters.js`
- [x] Standardize Core SVG templates (`src/visuals/templates/`) on CSS-variable-driven `render*` functions (`renderSiteMarker`, `renderExportIcon`, `renderOrnamentIcon`, `renderOrnamentPortal`, `renderTargetOrnament`) with zero inline styles and unit tests
- [x] Replace `src/js/ui/marker-template.js` usages with Core's `renderSiteMarker` and `renderOrnamentPortal`, then delete `marker-template.js`
- [x] Export typed `MAP_PANES` constants (`ornamentPane`, `ornamentFrontPane`, `targetPane`, `shardPane`) in `MapManager.ts`
- [x] Import Core `visuals/visuals.css` in `src/index.ts` and remove duplicated marker/radar CSS rules from `src/assets/main.css`

### Phase 5b-2: Elevation Overlay Refactor
- [x] Extract hypsometric HSV/RGB color math into `src/ui/map/elevationMath.ts` and viewport grid sampling/range aggregation into `src/ui/map/elevationRange.ts` with unit tests
- [x] Extract `ElevationLegend` into `src/ui/map/ElevationLegend.ts`
- [x] Refactor `src/ui/map/ElevationOverlay.ts` to delegate Terrarium decoding, tile reads (`_getElevation`), and hillshade intensity to `leaflet-relief`, sample DEM data inside `_fillHillshadeTile` (single fetch per tile), evict `tileRangeCache` on `tileunload`, and remove shadowed `leaflet-relief` stubs from `src/types/ambient.d.ts`
- [x] Delete `src/js/ui/map/elevation.js` (including unused `getElevationForLatLng` dead code)

> *Deferred items (Theming Engine & Base-Layer Sync, Consolidated Controls Menu, `lit-html` evaluation, and IITC Plugin UI component refactor) have been moved to [Potential Future Enhancements](./future-enhancements.md) for `v2.1+`.*

### Phase 5c: Details Panel & Core Scoring Views in TypeScript
- [x] Stay framework-free TypeScript (skip `lit-html` for V2; align with Core's pure HTML renderers + `TooltipHost`)
- [x] Migrate `src/js/ui/details-panel.js` → `src/ui/details/DetailsPanel.ts` (typed `L.Control`)
- [x] Integrate Core's `ScoringTable` and `ShardJumpGrouper`, driving scores natively from `SiteState` / `SiteAnalysis` (omit scores when wave states are absent or season points are not required, removing the legacy `SeasonDataStore` `fullEvent.scores` bridge and `getScoresText` pre-event workaround)
- [x] Wire interactive Wave summary, Goal, and Link scoring breakdown popover tooltips (`TooltipHost`)
- [x] Add minimal CSS alignment in `src/assets/main.css` so Core's `display.css` scoring table and popovers render cleanly in the details panel (full theme engine deferred to `v2.1+`)

### Phase 5d: Core Scoring Analysis & SiteSummaryTable Tidy-Up (Core → Map → Plugin)
- [x] *CP1–CP2 (Core config, `BaseStatistics` & `ShardJumpWindow.scoring`):* Align `season_manifest.json` & `event_blueprints.json` (`jump_any_1p`, optional `scoring`, `seasonPointsPool`), split `BaseStatistics` (`telemetry` vs. `scoring?`) & `ShardJumpWindowScoring`, distinguish `FactionPoints` vs. sparse `FactionCounts`, delete `JumpWindowUtilities`, and regenerate Core Zod schemas
- [x] *CP3–CP3b (Core `SiteScores`, `SiteSummaryTable`, `Wave.ts` & `SiteTooltip`):* Replace `seasonPointsResult` with optional `SiteScores` + `getSiteScore`, rename `SeasonPointsCalculator` → `SiteScoreCalculator`, split `ScoringTable` into `SiteSummaryTable` (`SiteScoresTable`, `SiteJumpsTable`, `SiteTableTemplates`) + `JumpsTooltip`, extract `Wave.ts` with `windowNumber`, fix `P1` & `W1`, and show `Jumps:` on unscored sites in `SiteTooltip`
- [x] *CP4 (Map consumer):* Remove dead legacy `counters` bridge in `SeasonDataStore.ts`; adopt `getSiteScore`, `sumFactionTotals`, unscored `"Total Jumps"` groups/tooltips, `renderSiteSummaryTable`, `createSiteSummaryTooltipResolvers`, `statistics.telemetry.shards`, and `windowNumber` across Map source/tests; regenerate `gen/data/*.json`
- [x] *CP5 (Plugin consumer & Outer Gate):* Adopt `getSiteScore`, unscored `Jumps` summary, `renderSiteSummaryTable`, `createSiteSummaryTooltipResolvers`, and `windowNumber` in `iitc-plugin-site-observer` (plus telemetry-only IndexedDB `DB_VERSION = 3` and in-memory memoised `analysis` in `SiteStateManager`), then pass Outer Gate `review-branch` + full `validate` across Core, Map, and Plugin

### Pre-5e: Deterministic Real-Data Render Smoke Suite & Dev `?now` Override (Map + Core)
- [ ] Add deterministic real-data Vitest render smoke suite (promoted from Phase 6 to guard 5e–5i UI refactors): all-seasons state-agnostic invariant sweep across `gen/data/*.json` (no throws, `undefined`/`NaN`/`[object Object]`, or stray inline styles; all rendered `data-tooltip-type` triggers resolve cleanly) + frozen historical completed archetypes (incl. conditional `MAC` column and Skirmish Wave 1 duration) + in-memory `nowMs` time-traveled lifecycle states (Upcoming, Discovery/ornaments-only, Active, Grace, Past no-data, and stationary-shard unscored sites with `nonMoving > 0` / `shardJumpWindows: []` vs. pre-event `targets`-only sites), ensuring `prepare:data` runs before the smoke check in `validate`
- [ ] Fix `W5`: omit empty `<tbody>` (or render `"No jumps recorded"`) in Core `WaveTooltip.ts` for pre-Jump-1 waves (`shardJumpWindows: []`) alongside pre-Jump-1 smoke coverage
- [ ] Add dev-only `?now=<ISO|epochMs>` query-parameter override (ignored in production builds) to preview Upcoming, Discovery, Active, and Grace site markers/badges/tooltips locally

### Phase 5e: Core Site Phase Refinement & Status Badges (Core → Plugin + Map)
- [ ] Refine post-event `calculateSitePhase` in Core `src/sites/Site.ts` (`expected > 0` guard; `actual > 0 && nowMs >= staleMs` → `Complete`) and update `Site.test.ts`
- [ ] Elevate `.site-status-badge` & `.phase-*` styles from Plugin `src/ui/styles.css` into Core `src/visuals/display.css`, add a shared `renderSiteStatusBadge` helper in `src/display/SiteStatus.ts`, and remove duplicate CSS from Plugin
- [ ] Replace the inline `Starts in` / `Active` countdown in Map `siteDetails.ts` with non-`Complete` status badges and adopt the shared helper in Plugin `SiteTableComponent.ts`
- [ ] Sync rebuilt Core to siblings and verify `validate` passes in Core, Plugin, and Map

### Phase 5f: SeasonLayer.ts & UIController Season Glue (Map + Core SiteTooltip Polish)
- [ ] Polish Core `SiteTooltip.ts` (replace inline `style="color:..."` with `.faction-*` CSS classes, escape `siteName` / `eventTypeLabel` via `escapeHtml`, and align phase/grace logic with `calculateSitePhase`)
- [ ] Migrate `src/js/ui/series-renderer.js` → `src/ui/layers/SeasonLayer.ts` (consuming `SiteState`, Core `calculateSitePhase`, and Core `renderSiteTooltip` with injected `ConfigRegistry`, `SeasonDataStore`, `MapState`, and `Router`; omit legacy `CUSTOM_SEASON_ID` refresh branches)
- [ ] Move `subscribeHoveredSite` handling into `SeasonLayer.ts`, wrap `UIController.onViewChange` with `try/catch` + sequence guard (`W4`), and delete `src/js/ui/series-renderer.js`
- [ ] Retire `src/ui/details/siteScores.ts` (+ `.test.ts`): delete `renderInlineScores` (superseded by Core `renderSiteTooltip`), move `resolveSiteOutcome` into `SeasonLayer.ts`, and inline `resolveSiteJumps` into `seasonDetails.ts` (and tidy `hasScores` → `hasValues` and redundant `!hasAnyScores` guard in `seasonDetails.ts` — `S5`)

### Phase 5g: DetailsPanel Ornament Toggle & Drop Site Control (Map)
- [ ] Decide ornament state scope on `MapState`: reuse existing persisted `LayerPreferences.ornaments` (`subscribeLayerPreferences`) vs. switch to ephemeral per-site state (if ephemeral, evaluate generalizing `MapState` subscriptions alongside `hoveredSiteId`)
- [ ] Convert the ornamented portals indicator in `DetailsPanel` (`siteDetails.ts` + `detailsInteractions.ts`) into an ornament visibility toggle button for sites with >10 ornamented portals (matching the default-visibility threshold, synced with `MapState` and `UIController`)
- [ ] Remove `getSiteControl`, `waveControlPanel`, legacy `overlayadd`/`overlayremove` ornament listeners, and `.ingress-wave-control` CSS from `UIController.ts`, `site-renderer.js`, and `src/assets/main.css`

### Phase 5h: SiteLayer.ts & WaveLayer.ts (Map + Core Portal/Path Tooltip Polish)
- [ ] Polish Core `PortalTooltip.ts` and `PathTooltip.ts` (escape portal titles via `escapeHtml`, replace inline `style="color:..."` with `.faction-*` CSS classes, and support an optional wave-scoped `targetFaction` override on `PortalTooltipOptions`)
- [ ] Migrate `src/js/ui/site-renderer.js` → `src/ui/layers/SiteLayer.ts` & `src/ui/layers/WaveLayer.ts` (extracting pure testable helpers for shard motion / bidirectional dash-array geometry), consuming `SiteState` / `analysis.shardPaths` directly on `MAP_PANES` and binding Core `renderPortalTooltip` & `renderPathTooltip`
- [ ] Audit and handle dual-wave shards & per-wave link rendering on `2026-plusgamma-jelgava` (`15` shards spawned in Wave `w` and jumped/despawned `31m` later in Wave `w + 1`), verifying per-wave shard/link visibility in `WaveLayer.ts` and reviewing whether `StatisticsCalculator` should deduplicate dual-wave shards in site-level `telemetry.shards` (`18+27` vs. `18+12`)
- [ ] Delete `src/js/ui/site-renderer.js`

### Phase 5i: Remove Custom Upload & Zero-JS Cutover (Map)
- [ ] Remove Custom Upload / Custom Season (`CUSTOM_SEASON_ID` branches, `onCustomFileChange` wiring, `.details-custom-upload` CSS, and related tests across `SeasonDataStore.ts`, `Router.ts`, `UIController.ts` — eliminating `S2`, `DetailsPanel.ts`, `detailsInteractions.ts`, `seasonDetails.ts`, and `index.ts`); clean `SiteState`-JSON import is parked in [future-enhancements.md](./future-enhancements.md) for `v2.1+`
- [ ] Delete `src/js/` completely (`custom-file-handler.js`, `json-parser-worker.js`, `date-helpers.js`), eliminating the final 3 ESLint `Date` warnings
- [ ] Delete `src/config/EventConfig.ts` singleton, `registerLegacyRouter`/`navigate` in `src/routing/Router.ts`, and `adaptSiteStateToLegacy` + all `@deprecated` legacy helpers/singleton in `src/data/SeasonDataStore.ts`
- [ ] Set `"allowJs": false` in `tsconfig.json` (scoping `include` to `src/**/*` and `scripts/**/*.ts`) and run full `npm run validate`

### Phase 5j: Core Pre-`v1.0.0` Schema & Deprecated Cleanup (Core → Map + Plugin)

Measured across all 10 generated V2 season JSON files (`gen/data/*.json`: 256 sites, 8,459 link moves; **6,180.97 KB** raw / **963.52 KB** gzip):

| Attribute | Occurrences | Saved Raw | Saved Gzip | Status & Action |
| :--- | ---: | ---: | ---: | :--- |
| `ShardMove.scoredRules` | 8,239 moves (438 multi-rule) | 276.67 KB (4.5%) | 7.37 KB (0.8%) | Pure in-memory intermediate (`LinkScoringEngine` → `ShardJumpWindowBuilder`); refactor out of persisted `ShardMove`. |
| `ShardMove.dest` | 8,479 occurrences | 84.44 KB (1.4%) | 18.07 KB (1.9%) | Derivable from `pathKey` + `origin`; keep for readability. |
| `ShardTelemetryEntry.mismatch` & `.invalid` | 1,066 occurrences | 52.49 KB (0.8%) | 4.49 KB (0.5%) | Keep — required for Plugin IndexedDB re-analysis. |
| `SiteAnalysis.centroid` | 256 occurrences | 11.93 KB (0.2%) | 3.81 KB (0.4%) | Keep — read by Plugin `SiteTableComponent` for centering. |
| `SiteStateMetadata.lastUpdated` | 256 occurrences | 7.00 KB (0.1%) | 1.13 KB (0.1%) | Keep — tracks freshness in Plugin IndexedDB. |
| `SiteStatistics` anomaly fields (`mismatchedMoves`, `extendedJumpWindows`, `invalidActions`) | 141 occurrences | 2.80 KB (0.0%) | 0.62 KB (0.1%) | Keep — replaces legacy CSV validation reports. |
| `ObservedPortal.guid` | 0 in Map JSON | 0.00 KB (0.0%) | 0.00 KB (0.0%) | Keep — used by Plugin `SiteDiscoveryExporter`. |

- [ ] Remove deprecated Core aliases (`FactionMetadata` & `FACTIONS` in `src/common/Alignment.ts`; `FACTION_COLORS` in `src/visuals/Colors.ts` — verified zero usages across all 3 repos)
- [ ] Refactor `ShardMove.scoredRules` into an in-memory `Map<ShardMove, string[]>` returned from `LinkScoringEngine.scorePaths()` and passed into `ShardJumpWindowBuilder` inside `SiteStateAnalyser.analyse()`, removing `scoredRules` from persisted `ShardMove`
- [ ] Update `ingress-shards.github.io/scripts/generate-year-review.ts` (line 434) from `(move.scoredRules?.length ?? 0) > 0` to `(move.totalPoints ?? 0) > 0` (and remove dead `siteConfigById` + read site-level `statistics.telemetry.shards` directly — `S5`)
- [ ] Confirm kept persisted `SiteState` attributes (`dest`, `mismatch`/`invalid`, `centroid`, `lastUpdated`, `SiteStatistics` anomalies, `guid`), regenerate Core Zod schemas and Map `gen/data/*.json`, sync rebuilt Core to siblings, and verify `validate` passes in Core, Plugin, and Map
- [ ] Wire up Prettier across repos (`prettier` devDependency, `format` / `format:check` in `validate:check`, aligned `tabWidth` & `printWidth` across `.prettierrc` / `.editorconfig`, and `.vscode/settings.json` default formatter) as a standalone formatting-only PR
- [ ] Tidy `ingress-events-core` after removing `exactOptionalPropertyTypes: true` (drop redundant `| undefined` on optional properties and simplify unnecessary `...(x && { x })` conditional spreads where safe, keeping `Object.keys`/empty-object checks accurate)
- [ ] Evaluate renaming `FactionPoints` / `createFactionPoints` → `FactionTotals` / `createFactionTotals` before Core `v1.0.0` (confirm whether a two-noun split — sparse `FactionCounts` tallies vs. normalised `FactionTotals` matching `sumFactionTotals` — is worth the churn across Core, Map, and Plugin)

### Phase 6: Semantic Parity Verification & Testing
- [ ] Implement `scripts/verify-v1-v2-parity.ts` checking the 5 Domain Invariants (site/wave scores, portal & target counts, shard paths & moves, jump windows, and site statistics)
- [ ] Run parity checks across all historical seasons (`2024-erasedmem` through `2026-cygnus`)
- [ ] Visual spot-check on Anomaly, Skirmish, Storm, and StandBy archetype sites via local preview

### Phase 7: Cross-Repo Release & Cutover to V2
- [ ] Merge `feat/map-v2-alignment` → `main` in `ingress-events-core` and publish **`v1.0.0`**
- [ ] Bump `@ingress-shards/ingress-events-core` to `^1.0.0` in `iitc-plugin-site-observer` and merge `feat/map-v2-alignment` → `main`
- [ ] Bump `@ingress-shards/ingress-events-core` to `^1.0.0` in `ingress-shards.github.io` and remove local sibling `paths` override from `tsconfig.json`
- [ ] Final `npm run validate` pass in `ingress-shards.github.io`
- [ ] PR from `feat/v2-core-integration` to `main`, tag **`v2.0.0`** via Conventional Commits, and verify GitHub Pages deployment
