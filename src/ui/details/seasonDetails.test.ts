import { describe, expect, it } from "vitest";
import type { EventMetadata, EventType, SeasonMetadata, SiteConfig, SiteStateMap } from "@ingress-shards/ingress-events-core";
import { CUSTOM_SEASON_ID } from "../../data/SeasonDataStore.js";
import { renderSeasonDetails } from "./seasonDetails.js";

const EVENT_BRANDS: Record<EventType, EventMetadata> = {
    ANOMALY: { label: "Anomaly" },
    SKIRMISH: { label: "Skirmish" },
    INVESTIGATION: { label: "Investigation" },
    SINGULAR: { label: "Singular" },
    STORM: { label: "Storm" },
    SINGLE_SHARD: { label: "Single Shard" },
    MULTIPLE_SHARDS: { label: "Multiple Shards" },
    UNKNOWN: { label: "Unknown" },
};

const SEASON_METADATA: SeasonMetadata = {
    id: "2026-apollo",
    name: "Apollo",
    year: 2026,
    overviewUrl: "https://ingress.com/news/apollo",
    events: [],
};

const createSite = (id: string, name: string, eventType: EventType, countryCode = "FI"): SiteConfig => ({
    seasonId: "2026-apollo",
    geocode: {
        id,
        name,
        eventType,
        latE6: 60_000_000,
        lngE6: 24_000_000,
        startTime: "2026-06-01T12:00:00Z[UTC]",
        timeZone: "UTC",
        countryCode,
    },
    timeline: {
        start: 1_780_315_200_000,
        preEventCutoff: 1_780_308_000_000,
        end: 1_780_318_800_000,
        activeDurationMinutes: 60,
        shards: [{ waveNumber: 1, start: 1_780_315_200_000, end: 1_780_318_800_000, expectedShards: 5 }],
    },
});

describe("seasonDetails", () => {
    it("renders fallback content when season metadata or sites are unavailable", () => {
        const missing = renderSeasonDetails({
            seasonId: "2026-missing",
            sites: [],
            siteStates: {},
            eventBrands: EVENT_BRANDS,
        });

        expect(missing.title).toBe("Details");
        expect(missing.content).toContain("Season information not available.");
        expect(missing.footer).toBe("");
    });

    it("formats header title with clickable season overview and bracketed review/plain year, without body metadata lines", () => {
        const site = createSite("2026-apollo-helsinki", "Helsinki", "ANOMALY");

        const withReviewYear = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites: [site],
            siteStates: {},
            eventBrands: EVENT_BRANDS,
            reviewYears: [2026],
        });

        expect(withReviewYear.title).toBe(
            '<a href="https://ingress.com/news/apollo" target="_blank" rel="noopener noreferrer">Apollo Season</a> (<a href="review/2026/" target="_blank" rel="noopener noreferrer">2026</a>)',
        );
        expect(withReviewYear.content).not.toContain("Year:");
        expect(withReviewYear.content).not.toContain("Season Overview");

        const withoutReviewYear = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites: [site],
            siteStates: {},
            eventBrands: EVENT_BRANDS,
            reviewYears: [2025],
        });

        expect(withoutReviewYear.title).toBe(
            '<a href="https://ingress.com/news/apollo" target="_blank" rel="noopener noreferrer">Apollo Season</a> (2026)',
        );

        const withoutOverviewUrl = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: { ...SEASON_METADATA, overviewUrl: "" },
            sites: [site],
            siteStates: {},
            eventBrands: EVENT_BRANDS,
            reviewYears: [],
        });

        expect(withoutOverviewUrl.title).toBe("Apollo Season (2026)");
    });

    it("renders scoring-styled site tables with blank site header, ENL before RES, and data-gated clickable rows", () => {
        const sites: SiteConfig[] = [
            createSite("2026-apollo-tokyo", "Tokyo, Japan", "SKIRMISH", "JP"),
            createSite("2026-apollo-helsinki", "Helsinki, Finland", "ANOMALY", "FI"),
            createSite("2026-apollo-oslo", "Oslo, Norway", "ANOMALY", "NO"),
            createSite("2026-apollo-zurich", "Zurich, Switzerland", "ANOMALY", "CH"),
        ];

        const siteStates: SiteStateMap = {
            "2026-apollo-helsinki": {
                metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    scores: { raw: { RES: 65, ENL: 35 } },
                    waves: {},
                },
            },
            "2026-apollo-oslo": {
                metadata: { siteId: "2026-apollo-oslo", seasonId: "2026-apollo", lastUpdated: 0 },
                telemetry: {
                    portals: {
                        1: {
                            title: "Oslo Portal",
                            latE6: 59_913_900,
                            lngE6: 10_752_200,
                            history: [{ type: "pre-event", timestamp: 1_780_308_000_000, ornId: "ap1" }],
                        },
                    },
                    shards: {},
                },
            },
            "2026-apollo-zurich": {
                metadata: { siteId: "2026-apollo-zurich", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    waves: { 1: { shardJumpWindows: [] } },
                },
            },
        };

        const details = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites,
            siteStates,
            eventBrands: EVENT_BRANDS,
            reviewYears: [2026],
        });

        // Grouping order follows EVENT_BRANDS
        const anomalyIndex = details.content.indexOf("3 Anomaly Sites");
        const skirmishIndex = details.content.indexOf("1 Skirmish Sites");
        expect(anomalyIndex).toBeGreaterThan(-1);
        expect(skirmishIndex).toBeGreaterThan(anomalyIndex);

        // Table styling & column structure (blank site header, ENL before RES, no MAC when unused)
        expect(details.content).toContain('<table class="scoring-table season-sites-table">');
        expect(details.content).toContain('<colgroup><col /><col class="faction-enl-bg" /><col class="faction-res-bg" /></colgroup>');
        expect(details.content).toContain('<thead><tr><th></th><th class="faction-enl">ENL</th><th class="faction-res">RES</th></tr></thead>');
        expect(details.content).not.toContain("faction-mac");

        // Helsinki (with scores): clickable row, ENL (35) then RES (65)
        expect(details.content).toContain(
            '<tr class="season-site-row nav-item" data-route="#/2026-apollo/helsinki" data-site-id="2026-apollo-helsinki"><td class="season-site-name"><span class="fi fi-fi"></span> Helsinki, Finland</td><td>35</td><td>65</td></tr>',
        );

        // Oslo (ornaments only, no scores): clickable row with '-' placeholders
        expect(details.content).toContain(
            '<tr class="season-site-row nav-item" data-route="#/2026-apollo/oslo" data-site-id="2026-apollo-oslo"><td class="season-site-name"><span class="fi fi-no"></span> Oslo, Norway</td><td>-</td><td>-</td></tr>',
        );

        // Zurich (empty SiteState stub) & Tokyo (missing SiteState): non-clickable disabled rows
        expect(details.content).toContain(
            '<tr class="season-site-row is-disabled"><td class="season-site-name"><span class="fi fi-ch"></span> Zurich, Switzerland</td><td>-</td><td>-</td></tr>',
        );
        expect(details.content).toContain(
            '<tr class="season-site-row is-disabled"><td class="season-site-name"><span class="fi fi-jp"></span> Tokyo, Japan</td><td>-</td><td>-</td></tr>',
        );

        expect(details.title).not.toContain("style=");
        expect(details.content).not.toContain("style=");
        expect(details.footer).toBe("Select a specific site for details.");
    });

    it("includes Machina column only for groups where at least one site has Machina points", () => {
        const sites: SiteConfig[] = [
            createSite("2026-apollo-helsinki", "Helsinki", "ANOMALY", "FI"),
            createSite("2026-apollo-tokyo", "Tokyo", "SKIRMISH", "JP"),
        ];
        const siteStates: SiteStateMap = {
            "2026-apollo-helsinki": {
                metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    scores: { raw: { RES: 4, ENL: 6, MAC: 2 } },
                    waves: {
                        1: {
                            points: { total: { RES: 4, ENL: 6, MAC: 2 } },
                            shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }],
                        },
                    },
                },
            },
            "2026-apollo-tokyo": {
                metadata: { siteId: "2026-apollo-tokyo", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    scores: { raw: { RES: 1, ENL: 3 } },
                    waves: {
                        1: {
                            points: { total: { RES: 1, ENL: 3 } },
                            shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }],
                        },
                    },
                },
            },
        };

        const details = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites,
            siteStates,
            eventBrands: EVENT_BRANDS,
        });

        expect(details.content).toContain('<col class="faction-mac-bg" />');
        expect(details.content).toContain('<th class="faction-mac">MAC</th>');
        expect(details.content).toContain('<td>6</td><td>4</td><td>2</td>');
        expect(details.content).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="4"></td></tr>');
        expect(details.content).toContain('<td class="faction-mac font-bold">2</td>');
    });

    it("renders tfoot Total row per scored event-type group and omits tfoot for unscored groups", () => {
        const sites: SiteConfig[] = [
            createSite("2026-apollo-helsinki", "Helsinki, Finland", "ANOMALY", "FI"),
            createSite("2026-apollo-bogota", "Bogotá, Colombia", "ANOMALY", "CO"),
            createSite("2026-apollo-oslo", "Oslo, Norway", "ANOMALY", "NO"),
            createSite("2026-apollo-tokyo", "Tokyo, Japan", "SKIRMISH", "JP"),
        ];
        const siteStates: SiteStateMap = {
            "2026-apollo-helsinki": {
                metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    scores: { raw: { ENL: 17.9, RES: 82.1 } },
                    waves: {},
                },
            },
            "2026-apollo-bogota": {
                metadata: { siteId: "2026-apollo-bogota", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    scores: { raw: { ENL: 57.4, RES: 42.6 } },
                    waves: {},
                },
            },
        };

        const details = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites,
            siteStates,
            eventBrands: EVENT_BRANDS,
        });

        expect(details.content).toContain(
            '<tfoot><tr class="scoring-footer-divider" aria-hidden="true"><td colspan="3"></td></tr><tr><td>Total</td><td class="faction-enl font-bold">75.3</td><td class="faction-res font-bold">124.7</td></tr></tfoot>',
        );
        expect(details.content.match(/<tfoot>/g)).toHaveLength(1);
    });

    it("renders Total Jumps footer and optional Machina column for unscored groups while omitting tfoot for unobserved groups", () => {
        const sites: SiteConfig[] = [
            createSite("2026-apollo-helsinki", "Helsinki, Finland", "ANOMALY", "FI"),
            createSite("2026-apollo-bogota", "Bogotá, Colombia", "ANOMALY", "CO"),
            createSite("2026-apollo-oslo", "Oslo, Norway", "ANOMALY", "NO"),
            createSite("2026-apollo-tokyo", "Tokyo, Japan", "SKIRMISH", "JP"),
        ];
        const siteStates: SiteStateMap = {
            "2026-apollo-helsinki": {
                metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    statistics: {
                        telemetry: {
                            shards: { moving: 3, nonMoving: 0 },
                            links: 4,
                            paths: 3,
                            jumps: { ENL: 10, RES: 6, MAC: 1 },
                        },
                    },
                    waves: {
                        1: { shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 2 }] },
                    },
                },
            },
            "2026-apollo-bogota": {
                metadata: { siteId: "2026-apollo-bogota", seasonId: "2026-apollo", lastUpdated: 0 },
                analysis: {
                    statistics: {
                        telemetry: {
                            shards: { moving: 2, nonMoving: 0 },
                            links: 3,
                            paths: 2,
                            jumps: { ENL: 4, RES: 9 },
                        },
                    },
                    waves: {
                        1: { shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }] },
                    },
                },
            },
        };

        const details = renderSeasonDetails({
            seasonId: "2026-apollo",
            seasonMetadata: SEASON_METADATA,
            sites,
            siteStates,
            eventBrands: EVENT_BRANDS,
        });

        expect(details.content).toContain('<th class="faction-mac">MAC</th>');
        expect(details.content).toContain(
            '<tr class="season-site-row nav-item" data-route="#/2026-apollo/helsinki" data-site-id="2026-apollo-helsinki"><td class="season-site-name"><span class="fi fi-fi"></span> Helsinki, Finland</td><td>10</td><td>6</td><td>1</td></tr>',
        );
        expect(details.content).toContain(
            '<tr class="season-site-row nav-item" data-route="#/2026-apollo/bogota" data-site-id="2026-apollo-bogota"><td class="season-site-name"><span class="fi fi-co"></span> Bogotá, Colombia</td><td>4</td><td>9</td><td>0</td></tr>',
        );
        expect(details.content).toContain(
            '<tr class="season-site-row is-disabled"><td class="season-site-name"><span class="fi fi-no"></span> Oslo, Norway</td><td>-</td><td>-</td><td>-</td></tr>',
        );
        expect(details.content).toContain(
            '<tfoot><tr class="scoring-footer-divider" aria-hidden="true"><td colspan="4"></td></tr><tr><td>Total Jumps</td><td class="faction-enl font-bold">14</td><td class="faction-res font-bold">15</td><td class="faction-mac font-bold">1</td></tr></tfoot>',
        );
        expect(details.content.match(/<tfoot>/g)).toHaveLength(1);
    });

    it("renders custom season upload input even when no sites are loaded, and appends sites table once uploaded", () => {
        const emptyCustom = renderSeasonDetails({
            seasonId: CUSTOM_SEASON_ID,
            sites: [],
            siteStates: {},
            eventBrands: EVENT_BRANDS,
        });

        expect(emptyCustom.title).toBe("Custom Season Details");
        expect(emptyCustom.content).toContain(`id="${CUSTOM_SEASON_ID}-file-input"`);
        expect(emptyCustom.footer).toBe("");

        const populatedCustom = renderSeasonDetails({
            seasonId: CUSTOM_SEASON_ID,
            sites: [createSite("custom-sample-1", "sample-1", "MULTIPLE_SHARDS")],
            siteStates: {
                "custom-sample-1": {
                    metadata: { siteId: "custom-sample-1", seasonId: CUSTOM_SEASON_ID, lastUpdated: 0 },
                    analysis: {
                        scores: { raw: { RES: 1, ENL: 2 } },
                        waves: {
                            1: {
                                points: { total: { RES: 1, ENL: 2 } },
                                shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }],
                            },
                        },
                    },
                },
            },
            eventBrands: EVENT_BRANDS,
        });

        expect(populatedCustom.content).toContain(`id="${CUSTOM_SEASON_ID}-file-input"`);
        expect(populatedCustom.content).toContain("1 Multiple Shards Sites");
        expect(populatedCustom.content).toContain('<table class="scoring-table season-sites-table">');
        expect(populatedCustom.footer).toBe("Select a specific site for details.");
    });

    it("escapes site names in rendered HTML", () => {
        const evilSite = createSite("custom-evil", 'Evil <img src=x> "A&B"', "MULTIPLE_SHARDS");
        const details = renderSeasonDetails({
            seasonId: CUSTOM_SEASON_ID,
            sites: [evilSite],
            siteStates: {
                "custom-evil": {
                    metadata: { siteId: "custom-evil", seasonId: CUSTOM_SEASON_ID, lastUpdated: 0 },
                    analysis: {
                        scores: { raw: { RES: 1, ENL: 2 } },
                        waves: {
                            1: {
                                points: { total: { RES: 1, ENL: 2 } },
                                shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }],
                            },
                        },
                    },
                },
            },
            eventBrands: EVENT_BRANDS,
        });

        expect(details.content).toContain("Evil &lt;img src=x&gt; &quot;A&amp;B&quot;");
        expect(details.content).toContain('data-site-id="custom-evil"');
        expect(details.content).toContain('data-route="#/custom/evil"');
        expect(details.content).not.toContain("<img");
    });
});
