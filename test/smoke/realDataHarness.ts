/**
 * Shared Real-Data Render Smoke Test Harness
 *
 * Provides common setup, lazy data loading, and HTML invariant assertions for all
 * real-data Vitest smoke suites under `test/smoke/`:
 *
 * - **`configRegistry` / `seasonIds`**: Real Core `ConfigRegistry` backed by
 *   `event_blueprints.json`, `season_manifest.json`, and `season_geocode.json`.
 * - **`getSeasonStates(seasonId)`**: Lazy per-season loader for `gen/data/<seasonId>.json`
 *   with an in-memory cache so focused suites only parse the seasons they exercise.
 *   Fails loudly with an actionable message if `npm run prepare:data` has not run.
 * - **`pinSmokeTestLocale()`**: Pins Core's locale to `"en-GB"` in `beforeAll` and resets
 *   it in `afterAll` so formatted dates, times, and durations do not drift between
 *   Windows and Linux CI environments.
 * - **`assertCleanHtml(...)`**: Verifies rendered HTML is non-empty, free of accidental
 *   `undefined` / `NaN` / `[object Object]` interpolations (case-sensitive so real portal
 *   titles like `"Nan"` do not false-positive), free of multiline empty `<tbody>` tags
 *   (`W5` regression guard), and free of stray inline `style=` attributes (unless opted
 *   out for `<colgroup>` widths or deferred Phase 5f/5h tooltips).
 * - **`extractTooltipTriggers(...)` / `createTriggerStub(...)`**: Extracts
 *   `data-tooltip-type` triggers and `data-*` dataset attributes from rendered HTML so
 *   suites can invoke Core tooltip resolvers directly in pure Node without jsdom.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect } from "vitest";
import eventBlueprints from "@ingress-shards/ingress-events-core/conf/event_blueprints.json";
import seasonManifest from "@ingress-shards/ingress-events-core/conf/season_manifest.json";
import seasonGeocode from "@ingress-shards/ingress-events-core/conf/season_geocode.json";
import {
    ConfigRegistry,
    MS_PER_MINUTE,
    setLocale,
    type EventBlueprints,
    type SeasonGeocode,
    type SeasonId,
    type SeasonManifest,
    type SiteConfig,
    type SiteId,
    type SiteStateMap,
} from "@ingress-shards/ingress-events-core";

const GEN_DATA_DIR = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../gen/data",
);

export const configRegistry = new ConfigRegistry(
    eventBlueprints as EventBlueprints,
    seasonManifest as SeasonManifest,
    seasonGeocode as SeasonGeocode,
);

export const seasonIds = configRegistry.getAllSeasonIds();

const seasonStatesCache = new Map<SeasonId, SiteStateMap>();

export function getSeasonStates(seasonId: SeasonId): SiteStateMap {
    const cached = seasonStatesCache.get(seasonId);
    if (cached) return cached;

    const filePath = path.join(GEN_DATA_DIR, `${seasonId}.json`);
    if (!existsSync(filePath)) {
        throw new Error(
            `Missing generated season data at ${filePath}. Run "npm run prepare:data" before running smoke tests.`,
        );
    }

    const parsed = JSON.parse(readFileSync(filePath, "utf-8")) as SiteStateMap;
    seasonStatesCache.set(seasonId, parsed);
    return parsed;
}

export function pinSmokeTestLocale(): void {
    beforeAll(() => {
        setLocale("en-GB");
    });

    afterAll(() => {
        setLocale(undefined);
    });
}

export function getSiteConfigOrThrow(siteId: SiteId): SiteConfig {
    const siteConfig = configRegistry.getSiteConfig(siteId);
    if (!siteConfig) {
        throw new Error(`Missing SiteConfig for ${siteId}.`);
    }
    return siteConfig;
}

export function getEventTypeLabel(siteConfig: SiteConfig): string {
    return configRegistry.blueprints.events[siteConfig.geocode.eventType]?.label ?? siteConfig.geocode.eventType;
}

export function getActiveEndMs(siteConfig: SiteConfig): number {
    return siteConfig.timeline.start + siteConfig.timeline.activeDurationMinutes * MS_PER_MINUTE;
}

export function createTriggerStub(dataset: Record<string, string>): HTMLElement {
    return { dataset } as unknown as HTMLElement;
}

function toCamelCase(kebab: string): string {
    return kebab.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

export interface ExtractedTrigger {
    tooltipType: string;
    dataset: Record<string, string>;
}

export function extractTooltipTriggers(html: string): ExtractedTrigger[] {
    const triggers: ExtractedTrigger[] = [];
    const tagPattern = /<[a-z]+\b[^>]*\bdata-tooltip-type="[^"]+"[^>]*>/gi;
    const attrPattern = /\bdata-([a-z-]+)="([^"]*)"/gi;

    for (const tagMatch of html.matchAll(tagPattern)) {
        const tag = tagMatch[0];
        const dataset: Record<string, string> = {};
        for (const attrMatch of tag.matchAll(attrPattern)) {
            const rawKey = attrMatch[1];
            const rawValue = attrMatch[2];
            if (rawKey !== undefined && rawValue !== undefined) {
                dataset[toCamelCase(rawKey)] = rawValue;
            }
        }
        if (dataset.tooltipType) {
            triggers.push({ tooltipType: dataset.tooltipType, dataset });
        }
    }
    return triggers;
}

export interface CleanHtmlOptions {
    allowInlineStyles?: boolean;
    allowColgroupStyles?: boolean;
}

export function assertCleanHtml(html: string | undefined, label: string, options: CleanHtmlOptions = {}): void {
    expect(html, `${label}: empty HTML`).toBeTruthy();
    const content = html ?? "";
    expect(content, `${label}: contains undefined`).not.toMatch(/\bundefined\b/);
    expect(content, `${label}: contains NaN`).not.toMatch(/\bNaN\b/);
    expect(content, `${label}: contains [object Object]`).not.toContain("[object Object]");
    expect(content, `${label}: contains empty tbody`).not.toMatch(/<tbody\b[^>]*>\s*<\/tbody>/i);

    if (!options.allowInlineStyles) {
        const styleChecked = options.allowColgroupStyles
            ? content.replace(/<colgroup>.*?<\/colgroup>/gs, "")
            : content;
        expect(styleChecked, `${label}: contains stray inline style`).not.toMatch(/\bstyle=/i);
    }
}
