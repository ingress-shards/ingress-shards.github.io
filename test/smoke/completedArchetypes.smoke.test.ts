/**
 * Real-Data Render Smoke Suite 2 — Frozen Historical Completed Archetypes
 *
 * Purpose:
 *   Locks in concrete real-world layouts across every historical event archetype so
 *   subsequent UI refactors (Phases 5e–5i) cannot silently alter conditional columns,
 *   table modes, headings, group dividers, or tooltip breakdowns for a single event type.
 *
 * Archetypes covered:
 *   1. Conditional `MAC` column:
 *      - Shown on scored MAC sites: `2024-erasedmem-san-salvador` (`0.5`) and
 *        `2025-plusalpha-panama-city` (`0.7`) in both season and site tables.
 *      - Omitted on `2024-sharedmem-chiang-mai` (unscored MAC jump <= 249.5m:
 *        `jumps.MAC === 1`, `scoreMAC === 0`) and on `2026-cygnus` (no MAC activity).
 *   2. Skirmish Wave 1 duration (`2024-sharedmem-chiang-mai`):
 *      - Verifies `WaveTooltip` renders `Wave 1 Summary`, `<th>Duration</th>`, and a
 *        formatted duration cell (`Ns` or `Nm Ns`).
 *   3. Unscored 2025 Anomaly (`2025-plusdelta-portland`):
 *      - Verifies `SiteJumpsTable` (`Total Jumps`, `data-tooltip-type="jumps"`, no
 *        `Score` / `Season Points`), season `Total Jumps` footer, and `Jumps:` in
 *        `renderSiteTooltip`.
 *   4. 2026 Anomaly with goals, Season Points & wave-group dividers (`2026-apollo-helsinki`):
 *      - Verifies `is-multi-wave has-goals`, `Score`, `Season Points`,
 *        `.scoring-group-divider` (`[[1,2],[3,4],[5,6]]`), and live resolution of
 *        `goals` (`Target Portal`) and `links` (`Rule`) tooltips.
 *   5. 2026 Investigation (`2026-plusgamma-jelgava`):
 *      - Verifies multi-wave scored layout without goals or Season Points.
 *   6. 2025 Singular (`2025-plustheta`):
 *      - Verifies compact single-wave layout and `Jump Summary` heading (not `Wave 1 Summary`).
 *   7. 2026 Storm (`2026-cygnus-suzhou` & `2026-cygnus-colombo`):
 *      - Verifies `jumpGroupSize: 3` grouped header (`J1-3`) with `Duration` omitted,
 *        and random teleport path tooltip (`3-9`, `randomly teleported`).
 *
 * Prerequisites:
 *   - Requires `gen/data/<seasonId>.json` for the referenced seasons (`npm run prepare:data`).
 *   - Locale is pinned to `"en-GB"` via `pinSmokeTestLocale()`.
 */
import { describe, expect, it } from "vitest";
import {
    MS_PER_DAY,
    createPathTooltipResolver,
    createSiteSummaryTooltipResolvers,
    getSiteScore,
    renderSiteTooltip,
    type SeasonId,
    type SiteId,
} from "@ingress-shards/ingress-events-core";
import { renderSeasonDetails } from "../../src/ui/details/seasonDetails.js";
import { renderSiteDetails } from "../../src/ui/details/siteDetails.js";
import {
    configRegistry,
    createTriggerStub,
    extractTooltipTriggers,
    getActiveEndMs,
    getEventTypeLabel,
    getSeasonStates,
    getSiteConfigOrThrow,
    pinSmokeTestLocale,
} from "./realDataHarness.js";

describe("frozen historical completed archetypes", () => {
    pinSmokeTestLocale();

    it("renders conditional MAC column only for scored MAC sites (San Salvador, Panama City) and omits it for unscored MAC jumps (Chiang Mai) and Cygnus", () => {
        const scoredMacSites: Array<{ seasonId: SeasonId; siteId: SiteId }> = [
            { seasonId: "2024-erasedmem", siteId: "2024-erasedmem-san-salvador" },
            { seasonId: "2025-plusalpha", siteId: "2025-plusalpha-panama-city" },
        ];

        for (const { seasonId, siteId } of scoredMacSites) {
            const siteStates = getSeasonStates(seasonId);
            const siteState = siteStates[siteId];
            expect(getSiteScore(siteState)?.MAC ?? 0, `${siteId} MAC score`).toBeGreaterThan(0);

            const seasonDetails = renderSeasonDetails({
                seasonId,
                seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
                sites: configRegistry.getSitesForSeason(seasonId),
                siteStates,
                eventBrands: configRegistry.blueprints.events,
            });
            expect(seasonDetails.content, `${seasonId} MAC header`).toContain('<th class="faction-mac">MAC</th>');
            expect(seasonDetails.content, `${seasonId} MAC total`).toContain('<td class="faction-mac font-bold">');

            const siteConfig = getSiteConfigOrThrow(siteId);
            const siteDetails = renderSiteDetails({
                seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
                siteConfig,
                eventTypeLabel: getEventTypeLabel(siteConfig),
                siteState,
                scoring: configRegistry.getSeasonEvent(siteId)?.mechanics.shards?.scoring,
                nowMs: getActiveEndMs(siteConfig) + 7 * MS_PER_DAY,
            });
            expect(siteDetails.content, `${siteId} site MAC header`).toContain('<th class="faction-mac">MAC</th>');
        }

        // Chiang Mai has an unscored MAC jump (<= 249.5m), so scored tables must omit the MAC column.
        const chiangMaiSeasonId: SeasonId = "2024-sharedmem";
        const chiangMaiSiteId: SiteId = "2024-sharedmem-chiang-mai";
        const chiangMaiStates = getSeasonStates(chiangMaiSeasonId);
        const chiangMaiState = chiangMaiStates[chiangMaiSiteId];
        expect(chiangMaiState?.analysis?.statistics?.telemetry.jumps?.MAC).toBe(1);
        expect(getSiteScore(chiangMaiState)?.MAC ?? 0).toBe(0);

        const chiangMaiConfig = getSiteConfigOrThrow(chiangMaiSiteId);
        const chiangMaiSiteDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(chiangMaiSeasonId),
            siteConfig: chiangMaiConfig,
            eventTypeLabel: getEventTypeLabel(chiangMaiConfig),
            siteState: chiangMaiState,
            scoring: configRegistry.getSeasonEvent(chiangMaiSiteId)?.mechanics.shards?.scoring,
            nowMs: getActiveEndMs(chiangMaiConfig) + 7 * MS_PER_DAY,
        });
        expect(chiangMaiSiteDetails.content).not.toContain("faction-mac");

        const sharedMemDetails = renderSeasonDetails({
            seasonId: chiangMaiSeasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(chiangMaiSeasonId),
            sites: configRegistry.getSitesForSeason(chiangMaiSeasonId),
            siteStates: chiangMaiStates,
            eventBrands: configRegistry.blueprints.events,
        });
        expect(sharedMemDetails.content).not.toContain("faction-mac");

        const cygnusDetails = renderSeasonDetails({
            seasonId: "2026-cygnus",
            seasonMetadata: configRegistry.getSeasonMetadata("2026-cygnus"),
            sites: configRegistry.getSitesForSeason("2026-cygnus"),
            siteStates: getSeasonStates("2026-cygnus"),
            eventBrands: configRegistry.blueprints.events,
        });
        expect(cygnusDetails.content).not.toContain("faction-mac");
    });

    it("renders Skirmish Wave 1 duration in WaveTooltip", async () => {
        const seasonId: SeasonId = "2024-sharedmem";
        const siteId: SiteId = "2024-sharedmem-chiang-mai";
        const siteStates = getSeasonStates(seasonId);
        const resolvers = createSiteSummaryTooltipResolvers(configRegistry, (id) => siteStates[id]);

        const html = await resolvers.wave!(createTriggerStub({ siteId, wave: "1" }));
        expect(html).toBeTruthy();
        expect(html).toContain("<strong>Wave 1 Summary</strong>");
        expect(html).toContain("<th>Duration</th>");
        expect(html).toMatch(/<td(?:\s+class="tooltip-mismatch")?>\d+(?:m \d+s|s)<\/td>/);
    });

    it("renders unscored 2025 Anomaly in Total Jumps mode", () => {
        const seasonId: SeasonId = "2025-plusdelta";
        const siteId: SiteId = "2025-plusdelta-portland";
        const siteStates = getSeasonStates(seasonId);
        const siteConfig = getSiteConfigOrThrow(siteId);
        const siteState = siteStates[siteId];
        const eventTypeLabel = getEventTypeLabel(siteConfig);
        const nowMs = getActiveEndMs(siteConfig) + 7 * MS_PER_DAY;

        const siteDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            siteConfig,
            eventTypeLabel,
            siteState,
            scoring: configRegistry.getSeasonEvent(siteId)?.mechanics.shards?.scoring,
            nowMs,
        });
        expect(siteDetails.content).toContain(">Total Jumps<");
        expect(siteDetails.content).toContain('data-tooltip-type="jumps"');
        expect(siteDetails.content).not.toContain(">Score<");
        expect(siteDetails.content).not.toContain(">Season Points<");

        const seasonDetails = renderSeasonDetails({
            seasonId,
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            sites: configRegistry.getSitesForSeason(seasonId),
            siteStates,
            eventBrands: configRegistry.blueprints.events,
        });
        expect(seasonDetails.content).toContain("Total Jumps");

        const siteTooltip = renderSiteTooltip({ siteConfig, eventTypeLabel, siteState, nowMs });
        expect(siteTooltip).toContain("Jumps:");
    });

    it("renders 2026 Apollo Anomaly with goals, Season Points, and wave-group dividers", async () => {
        const seasonId: SeasonId = "2026-apollo";
        const siteId: SiteId = "2026-apollo-helsinki";
        const siteStates = getSeasonStates(seasonId);
        const siteConfig = getSiteConfigOrThrow(siteId);

        const siteDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            siteConfig,
            eventTypeLabel: getEventTypeLabel(siteConfig),
            siteState: siteStates[siteId],
            scoring: configRegistry.getSeasonEvent(siteId)?.mechanics.shards?.scoring,
            nowMs: getActiveEndMs(siteConfig) + 7 * MS_PER_DAY,
        });
        expect(siteDetails.content).toContain("details-scoring-wrapper is-multi-wave has-goals");
        expect(siteDetails.content).toContain(">Score<");
        expect(siteDetails.content).toContain(">Season Points<");
        expect(siteDetails.content).toContain("scoring-group-divider");
        expect(siteDetails.content).toContain('data-tooltip-type="goals"');
        expect(siteDetails.content).toContain('data-tooltip-type="links"');
        expect(siteDetails.content).toContain('data-tooltip-type="wave"');

        const triggers = extractTooltipTriggers(siteDetails.content);
        const goalsTrigger = triggers.find((trigger) => trigger.tooltipType === "goals");
        const linksTrigger = triggers.find((trigger) => trigger.tooltipType === "links");
        expect(goalsTrigger).toBeDefined();
        expect(linksTrigger).toBeDefined();

        const resolvers = createSiteSummaryTooltipResolvers(configRegistry, (id) => siteStates[id]);
        const goalsHtml = await resolvers.goals!(createTriggerStub(goalsTrigger!.dataset));
        const linksHtml = await resolvers.links!(createTriggerStub(linksTrigger!.dataset));
        expect(goalsHtml).toContain("Target Portal");
        expect(linksHtml).toContain("Rule");
    });

    it("renders 2026 Investigation as multi-wave without goals or Season Points", () => {
        const seasonId: SeasonId = "2026-plusgamma";
        const siteId: SiteId = "2026-plusgamma-jelgava";
        const siteStates = getSeasonStates(seasonId);
        const siteConfig = getSiteConfigOrThrow(siteId);

        const siteDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            siteConfig,
            eventTypeLabel: getEventTypeLabel(siteConfig),
            siteState: siteStates[siteId],
            scoring: configRegistry.getSeasonEvent(siteId)?.mechanics.shards?.scoring,
            nowMs: getActiveEndMs(siteConfig) + 7 * MS_PER_DAY,
        });
        expect(siteDetails.content).toContain("is-multi-wave");
        expect(siteDetails.content).toContain(">Score<");
        expect(siteDetails.content).not.toContain("has-goals");
        expect(siteDetails.content).not.toContain(">Season Points<");
    });

    it("renders 2025 Singular single-wave Jump Summary tooltip", async () => {
        const seasonId: SeasonId = "2025-plustheta";
        const siteStates = getSeasonStates(seasonId);
        const singularSite = configRegistry
            .getSitesForSeason(seasonId)
            .find((site) => site.geocode.eventType === "SINGULAR" && getSiteScore(siteStates[site.geocode.id]) !== undefined);
        expect(singularSite, "expected at least one scored SINGULAR site in 2025-plustheta").toBeDefined();

        const siteId = singularSite!.geocode.id;
        const siteDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            siteConfig: singularSite!,
            eventTypeLabel: getEventTypeLabel(singularSite!),
            siteState: siteStates[siteId],
            scoring: configRegistry.getSeasonEvent(siteId)?.mechanics.shards?.scoring,
            nowMs: getActiveEndMs(singularSite!) + 7 * MS_PER_DAY,
        });
        expect(siteDetails.content).toContain("scoring-table-single-wave");
        expect(siteDetails.content).toContain(">Score<");

        const resolvers = createSiteSummaryTooltipResolvers(configRegistry, (id) => siteStates[id]);
        const waveHtml = await resolvers.wave!(createTriggerStub({ siteId, wave: "1" }));
        expect(waveHtml).toContain("<strong>Jump Summary</strong>");
        expect(waveHtml).not.toContain("Wave 1 Summary");
    });

    it("renders 2026 Storm grouped wave summary and teleport path tooltip", async () => {
        const seasonId: SeasonId = "2026-cygnus";
        const siteStates = getSeasonStates(seasonId);
        const suzhouId: SiteId = "2026-cygnus-suzhou";
        const suzhouConfig = getSiteConfigOrThrow(suzhouId);

        const suzhouDetails = renderSiteDetails({
            seasonMetadata: configRegistry.getSeasonMetadata(seasonId),
            siteConfig: suzhouConfig,
            eventTypeLabel: getEventTypeLabel(suzhouConfig),
            siteState: siteStates[suzhouId],
            scoring: configRegistry.getSeasonEvent(suzhouId)?.mechanics.shards?.scoring,
            nowMs: getActiveEndMs(suzhouConfig) + 7 * MS_PER_DAY,
        });
        expect(suzhouDetails.content).toContain("scoring-table-single-wave");
        expect(suzhouDetails.content).toContain(">45<");

        const resolvers = createSiteSummaryTooltipResolvers(configRegistry, (id) => siteStates[id]);
        const waveHtml = await resolvers.wave!(createTriggerStub({ siteId: suzhouId, wave: "1" }));
        expect(waveHtml).toContain("<strong>Jump Summary</strong>");
        expect(waveHtml).toContain("J1-3");
        expect(waveHtml).not.toContain("<th>Duration</th>");

        const pathResolver = createPathTooltipResolver(configRegistry, (id) => siteStates[id]);
        const teleportHtml = await pathResolver(
            createTriggerStub({ siteId: "2026-cygnus-colombo", pathKey: "3-9" }),
        );
        expect(teleportHtml).toContain("randomly teleported");
    });
});
