/**
 * Real-Data Render Smoke Suite 3 — In-Memory `nowMs` Lifecycle States & Edge Cases
 *
 * Purpose:
 *   Clones real `SiteConfig` / `SiteState` records (`2026-apollo-helsinki` and
 *   `2025-plusdelta-portland`) and time-travels `nowMs` relative to `start` and
 *   `activeEndMs` (`start + activeDurationMinutes * MS_PER_MINUTE`) to verify
 *   live-event lifecycle states and pre-Jump-1 edge cases that completed historical
 *   JSON files no longer trigger on their own.
 *
 * Lifecycle states covered:
 *   1. Upcoming (`start - 2d`, no site state): `Starts in` countdown, no ornaments or
 *      scoring table, disabled season row.
 *   2. Discovery (`start - 2d`, pre-event ornaments only): `Starts in`, ornament count,
 *      `Ornamented Portal` tooltip, interactive season row with `-` placeholders.
 *   3. Active pre-Jump-1 `targets`-only wave (`start + 5m`, `targets: 8`,
 *      `shardJumpWindows: []`): `Active: ... remaining`, `SiteScoresTable` row, and
 *      `WaveTooltip` rendering `<tr><td colspan="2">No jumps recorded</td></tr>` (`W5` guard).
 *   4. Stationary-shard unscored site (`start + 10m`, `nonMoving: 3`,
 *      `shardJumpWindows: []`): `SiteJumpsTable` shows `Total Jumps` with `No jumps recorded`
 *      wave tooltip, while `renderSeasonDetails` shows `-` (no phantom `<tfoot>`) and
 *      `renderSiteTooltip` omits `Jumps:`.
 *   5. Grace (`activeEndMs + 2h`, no site state): `Site Complete - compiling XM telemetry.`
 *      banner without countdowns.
 *   6. Past no-data (`activeEndMs + 7d`, no site state): `No data available`, disabled
 *      season row, no grace banner or scoring table.
 *
 * Prerequisites:
 *   - Requires `gen/data/2026-apollo.json` and `gen/data/2025-plusdelta.json`
 *     (`npm run prepare:data`).
 *   - Locale is pinned to `"en-GB"` via `pinSmokeTestLocale()`.
 */
import { describe, expect, it } from "vitest";
import {
    MS_PER_DAY,
    MS_PER_MINUTE,
    createSiteSummaryTooltipResolvers,
    renderSiteTooltip,
    type SeasonId,
    type SiteId,
    type SiteState,
} from "@ingress-shards/ingress-events-core";
import { renderSeasonDetails } from "../../src/ui/details/seasonDetails.js";
import { renderSiteDetails } from "../../src/ui/details/siteDetails.js";
import {
    assertCleanHtml,
    configRegistry,
    createTriggerStub,
    getActiveEndMs,
    getEventTypeLabel,
    getSeasonStates,
    getSiteConfigOrThrow,
    pinSmokeTestLocale,
} from "./realDataHarness.js";

describe("in-memory nowMs lifecycle states and pre-Jump-1 edge cases", () => {
    pinSmokeTestLocale();

    const helsinkiSeasonId: SeasonId = "2026-apollo";
    const helsinkiSiteId: SiteId = "2026-apollo-helsinki";
    const portlandSeasonId: SeasonId = "2025-plusdelta";
    const portlandSiteId: SiteId = "2025-plusdelta-portland";

    it("renders Upcoming state prior to event start with no site state", () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(helsinkiSiteId));
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = siteConfig.timeline.start - 2 * MS_PER_DAY;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            siteConfig,
            eventTypeLabel,
            nowMs,
        });
        expect(details.content).toContain("Starts in");
        expect(details.content).not.toContain("details-meta-ornaments");
        expect(details.content).not.toContain("scoring-table");
        assertCleanHtml(details.content, "Upcoming siteDetails");

        const tooltip = renderSiteTooltip({ siteConfig, eventTypeLabel, nowMs });
        expect(tooltip).not.toContain("Site Active");
        expect(tooltip).not.toContain("Site Complete");
        expect(tooltip).not.toContain("No data available");
        expect(tooltip).toContain("(");
        assertCleanHtml(tooltip, "Upcoming siteTooltip", { allowInlineStyles: true });

        const seasonDetails = renderSeasonDetails({
            seasonId: helsinkiSeasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            sites: [siteConfig],
            siteStates: {},
            eventBrands: configRegistry.blueprints.events,
        });
        expect(seasonDetails.content).toContain("season-site-row is-disabled");
        assertCleanHtml(seasonDetails.content, "Upcoming seasonDetails");
    });

    it("renders Discovery ornaments-only state before event start", () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(helsinkiSiteId));
        const baseState = structuredClone(getSeasonStates(helsinkiSeasonId)[helsinkiSiteId]!);
        const ornamentPortals = Object.fromEntries(
            Object.entries(baseState.telemetry?.portals ?? {}).filter(([, portal]) =>
                portal.history?.some((entry) => entry.type === "pre-event" && Boolean(entry.ornId)),
            ),
        );
        expect(Object.keys(ornamentPortals).length).toBeGreaterThan(0);

        const discoveryState: SiteState = {
            metadata: baseState.metadata,
            telemetry: { portals: ornamentPortals, shards: {} },
        };
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = siteConfig.timeline.start - 2 * MS_PER_DAY;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            siteConfig,
            eventTypeLabel,
            siteState: discoveryState,
            nowMs,
        });
        expect(details.content).toContain("Starts in");
        expect(details.content).toContain("details-meta-ornaments");
        expect(details.content).not.toContain("scoring-table");
        assertCleanHtml(details.content, "Discovery siteDetails");

        const tooltip = renderSiteTooltip({
            siteConfig,
            eventTypeLabel,
            siteState: discoveryState,
            nowMs,
        });
        expect(tooltip).toContain("Ornamented Portal");
        expect(tooltip).not.toContain("No data available");
        assertCleanHtml(tooltip, "Discovery siteTooltip", { allowInlineStyles: true });

        const seasonDetails = renderSeasonDetails({
            seasonId: helsinkiSeasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            sites: [siteConfig],
            siteStates: { [helsinkiSiteId]: discoveryState },
            eventBrands: configRegistry.blueprints.events,
        });
        expect(seasonDetails.content).toContain("season-site-row nav-item");
        expect(seasonDetails.content).toContain("<td>-</td><td>-</td>");
        assertCleanHtml(seasonDetails.content, "Discovery seasonDetails");
    });

    it("renders Active pre-Jump-1 targets-only wave with W5 empty-state WaveTooltip", async () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(helsinkiSiteId));
        const baseState = structuredClone(getSeasonStates(helsinkiSeasonId)[helsinkiSiteId]!);
        const targetPortals = Object.fromEntries(
            Object.entries(baseState.telemetry?.portals ?? {}).filter(([, portal]) =>
                portal.history?.some((entry) => entry.type === "target"),
            ),
        );
        expect(Object.keys(targetPortals).length).toBeGreaterThan(0);

        const preJumpState: SiteState = {
            metadata: baseState.metadata,
            telemetry: { portals: targetPortals, shards: {} },
            analysis: {
                waves: {
                    1: {
                        shardJumpWindows: [],
                        statistics: {
                            telemetry: {
                                shards: { moving: 0, nonMoving: 0 },
                                links: 0,
                                paths: 0,
                                targets: 8,
                            },
                        },
                    },
                },
            },
        };
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = siteConfig.timeline.start + 5 * MS_PER_MINUTE;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            siteConfig,
            eventTypeLabel,
            siteState: preJumpState,
            scoring: configRegistry.getSeasonEvent(helsinkiSiteId)?.mechanics.shards?.scoring,
            nowMs,
        });
        expect(details.content).toContain("Active:");
        expect(details.content).toContain("remaining");
        expect(details.content).toContain("scoring-table");
        expect(details.content).toContain('data-tooltip-type="wave"');
        assertCleanHtml(details.content, "Active pre-Jump-1 siteDetails", { allowColgroupStyles: true });

        const resolvers = createSiteSummaryTooltipResolvers(
            configRegistry,
            (id) => (id === helsinkiSiteId ? preJumpState : undefined),
        );
        const waveHtml = await resolvers.wave!(createTriggerStub({ siteId: helsinkiSiteId, wave: "1" }));
        expect(waveHtml).toBeTruthy();
        expect(waveHtml).toContain("<strong>Wave 1 Summary</strong>");
        expect(waveHtml).toContain("Targets: 8");
        expect(waveHtml).toContain('<tr><td colspan="2">No jumps recorded</td></tr>');
        assertCleanHtml(waveHtml!, "pre-Jump-1 WaveTooltip");

        const tooltip = renderSiteTooltip({
            siteConfig,
            eventTypeLabel,
            siteState: preJumpState,
            nowMs,
        });
        expect(tooltip).toContain("<strong>Site Active</strong>");
        expect(tooltip).toContain("remaining");
        assertCleanHtml(tooltip, "Active pre-Jump-1 siteTooltip", { allowInlineStyles: true });
    });

    it("renders stationary-shard unscored site cleanly without empty tbody or phantom jumps", async () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(portlandSiteId));
        const baseState = structuredClone(getSeasonStates(portlandSeasonId)[portlandSiteId]!);
        const firstShardEntry = Object.entries(baseState.telemetry?.shards ?? {})[0];
        expect(firstShardEntry).toBeDefined();

        const stationaryState: SiteState = {
            metadata: baseState.metadata,
            telemetry: {
                portals: baseState.telemetry?.portals ?? {},
                shards: { [firstShardEntry![0]]: firstShardEntry![1] },
            },
            analysis: {
                statistics: {
                    telemetry: {
                        shards: { moving: 0, nonMoving: 3 },
                        links: 0,
                        paths: 0,
                    },
                },
                waves: {
                    1: {
                        shardJumpWindows: [],
                        statistics: {
                            telemetry: {
                                shards: { moving: 0, nonMoving: 3 },
                                links: 0,
                                paths: 0,
                            },
                        },
                    },
                },
            },
        };
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = siteConfig.timeline.start + 10 * MS_PER_MINUTE;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(portlandSeasonId),
            siteConfig,
            eventTypeLabel,
            siteState: stationaryState,
            scoring: configRegistry.getSeasonEvent(portlandSiteId)?.mechanics.shards?.scoring,
            nowMs,
        });
        expect(details.content).toContain(">Total Jumps<");
        expect(details.content).not.toContain(">Score<");
        assertCleanHtml(details.content, "stationary-shard siteDetails", { allowColgroupStyles: true });

        const resolvers = createSiteSummaryTooltipResolvers(
            configRegistry,
            (id) => (id === portlandSiteId ? stationaryState : undefined),
        );
        const waveHtml = await resolvers.wave!(createTriggerStub({ siteId: portlandSiteId, wave: "1" }));
        expect(waveHtml).toBeTruthy();
        expect(waveHtml).toContain('<tr><td colspan="2">No jumps recorded</td></tr>');
        assertCleanHtml(waveHtml!, "stationary-shard WaveTooltip");

        const seasonDetails = renderSeasonDetails({
            seasonId: portlandSeasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(portlandSeasonId),
            sites: [siteConfig],
            siteStates: { [portlandSiteId]: stationaryState },
            eventBrands: configRegistry.blueprints.events,
        });
        expect(seasonDetails.content).toContain("season-site-row nav-item");
        expect(seasonDetails.content).toContain("<td>-</td><td>-</td>");
        expect(seasonDetails.content).not.toContain("<tfoot>");
        assertCleanHtml(seasonDetails.content, "stationary-shard seasonDetails");

        const tooltip = renderSiteTooltip({
            siteConfig,
            eventTypeLabel,
            siteState: stationaryState,
            nowMs,
        });
        expect(tooltip).not.toContain("Jumps:");
        assertCleanHtml(tooltip, "stationary-shard siteTooltip", { allowInlineStyles: true });
    });

    it("renders Grace period banner after activeEndMs with no telemetry", () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(helsinkiSiteId));
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = getActiveEndMs(siteConfig) + 2 * 60 * MS_PER_MINUTE;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            siteConfig,
            eventTypeLabel,
            nowMs,
        });
        expect(details.content).not.toContain("Starts in");
        expect(details.content).not.toContain("Active:");
        assertCleanHtml(details.content, "Grace siteDetails");

        const tooltip = renderSiteTooltip({ siteConfig, eventTypeLabel, nowMs });
        expect(tooltip).toContain("<strong>Site Complete</strong> - <em>compiling XM telemetry.</em>");
        assertCleanHtml(tooltip, "Grace siteTooltip", { allowInlineStyles: true });
    });

    it("renders Past no-data state after grace window expires", () => {
        const siteConfig = structuredClone(getSiteConfigOrThrow(helsinkiSiteId));
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = getActiveEndMs(siteConfig) + 7 * MS_PER_DAY;

        const details = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            siteConfig,
            eventTypeLabel,
            nowMs,
        });
        expect(details.content).not.toContain("Starts in");
        expect(details.content).not.toContain("Active:");
        expect(details.content).not.toContain("scoring-table");
        assertCleanHtml(details.content, "Past no-data siteDetails");

        const tooltip = renderSiteTooltip({ siteConfig, eventTypeLabel, nowMs });
        expect(tooltip).not.toContain("Site Complete");
        expect(tooltip).toContain("<em>No data available</em>");
        assertCleanHtml(tooltip, "Past no-data siteTooltip", { allowInlineStyles: true });

        const seasonDetails = renderSeasonDetails({
            seasonId: helsinkiSeasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(helsinkiSeasonId),
            sites: [siteConfig],
            siteStates: {},
            eventBrands: configRegistry.blueprints.events,
        });
        expect(seasonDetails.content).toContain("season-site-row is-disabled");
        assertCleanHtml(seasonDetails.content, "Past no-data seasonDetails");
    });
});
