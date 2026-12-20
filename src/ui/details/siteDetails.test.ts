import { describe, expect, it } from "vitest";
import type { SeasonMetadata, SiteConfig, SiteState } from "@ingress-shards/ingress-events-core";
import { parseWaveNumber, renderSiteDetails } from "./siteDetails.js";

const SEASON_METADATA: SeasonMetadata = {
    id: "2026-apollo",
    name: "Apollo",
    year: 2026,
    overviewUrl: "https://ingress.com/news/apollo",
    events: [],
};

const BASE_START_MS = 1_780_315_200_000;

const createSiteConfig = (waveCount = 1, withTargets = false): SiteConfig => {
    const waves = Array.from({ length: waveCount }, (_, index) => {
        const waveNumber = index + 1;
        const start = BASE_START_MS + index * 3_600_000;
        return {
            waveNumber,
            start,
            end: start + 1_800_000,
            expectedShards: 5,
        };
    });

    return {
        seasonId: "2026-apollo",
        geocode: {
            id: "2026-apollo-helsinki",
            name: "Helsinki, Finland",
            eventType: "ANOMALY",
            latE6: 60_169_900,
            lngE6: 24_938_400,
            startTime: "2026-06-01T12:00:00Z[UTC]",
            timeZone: "UTC",
            countryCode: "FI",
        },
        timeline: {
            start: BASE_START_MS,
            preEventCutoff: BASE_START_MS - 7_200_000,
            end: BASE_START_MS + waveCount * 3_600_000,
            activeDurationMinutes: 60,
            shards: waves,
            ...(withTargets && {
                targets: [{ waveNumber: 1, start: BASE_START_MS, end: BASE_START_MS + 1_800_000 }],
            }),
        },
    };
};

describe("siteDetails", () => {
    it("parses valid wave-* identifiers and rejects invalid inputs", () => {
        expect(parseWaveNumber("wave-1")).toBe(1);
        expect(parseWaveNumber("wave-12")).toBe(12);
        expect(parseWaveNumber(undefined)).toBeUndefined();
        expect(parseWaveNumber("")).toBeUndefined();
        expect(parseWaveNumber("all")).toBeUndefined();
        expect(parseWaveNumber("wave-0")).toBeUndefined();
        expect(parseWaveNumber("wave-abc")).toBeUndefined();
    });

    it("renders calendar date with Date tooltip and omits ornaments and scoring table pre-event", () => {
        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(2, true),
            eventTypeLabel: "Anomaly",
            nowMs: BASE_START_MS - 1_800_000,
        });

        expect(details.title).toBe("Apollo Anomaly<br/>Helsinki, Finland");
        expect(details.flagHtml).toContain("fi-fi");
        expect(details.content).toContain('<span class="details-meta-date" title="Date">');
        expect(details.content).toContain("details-meta-icon");
        expect(details.content).toContain("Starts in");
        expect(details.content).not.toContain("Date:");
        expect(details.content).not.toContain("details-meta-ornaments");
        expect(details.content).not.toContain("details-panel-stats");
        expect(details.content).not.toContain("scoring-table");
        expect(details.content).not.toContain("style=");
    });

    it("renders active remaining countdown while site is live", () => {
        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(1, false),
            eventTypeLabel: "Skirmish",
            nowMs: BASE_START_MS + 900_000,
        });

        expect(details.content).toContain("Active:");
        expect(details.content).toContain("remaining");
    });

    it("renders Core hexagon ornament icon and count with Ornamented Portals tooltip without scoring table", () => {
        const ornamentOnlyState: SiteState = {
            metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
            telemetry: {
                portals: {
                    1: {
                        title: "Portal A",
                        latE6: 60_169_900,
                        lngE6: 24_938_400,
                        history: [{ type: "pre-event", timestamp: BASE_START_MS, ornId: "ap1" }],
                    },
                    2: {
                        title: "Portal B",
                        latE6: 60_170_000,
                        lngE6: 24_939_000,
                        history: [{ type: "target", timestamp: BASE_START_MS, ornId: "targetres" }],
                    },
                },
                shards: {},
            },
        };

        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(1, false),
            eventTypeLabel: "Anomaly",
            siteState: ornamentOnlyState,
            nowMs: BASE_START_MS - 3_600_000,
        });

        expect(details.content).toContain('<span class="details-meta-ornaments" title="Ornamented Portals">');
        expect(details.content).toContain("marker-svg-ornament");
        expect(details.content).toContain("<span>2</span>");
        expect(details.content).not.toContain("Ornamented Portals: 2");
        expect(details.content).not.toContain("details-panel-stats");
        expect(details.content).not.toContain("scoring-table");
    });

    it("renders single-wave analysed site with Core ScoringTable and no standalone shard/link stats", () => {
        const singleWaveState: SiteState = {
            metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
            telemetry: {
                portals: {},
                shards: {
                    1: { history: [{ action: "spawn", portalId: 1, moveTime: BASE_START_MS }] },
                    2: { history: [{ action: "spawn", portalId: 2, moveTime: BASE_START_MS }] },
                },
            },
            analysis: {
                scores: { raw: { ENL: 2, RES: 1 } },
                waves: {
                    1: {
                        points: { jumps: { ENL: 2, RES: 1 }, total: { ENL: 2, RES: 1 } },
                        shardJumpWindows: [{ scheduledStart: BASE_START_MS, actualEnd: BASE_START_MS + 1000, windowNumber: 1, actionCount: 3 }],
                        statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 3, paths: 2 } },
                    },
                },
            },
        };

        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(1, false),
            eventTypeLabel: "Skirmish",
            siteState: singleWaveState,
            nowMs: BASE_START_MS + 7_200_000,
        });

        expect(details.content).not.toContain("details-panel-stats");
        expect(details.content).not.toContain("2 Shards");
        expect(details.content).not.toContain("3 Links");
        expect(details.content).toContain('<table class="scoring-table scoring-table-single-wave">');
        expect(details.content).toContain(">Score<");
        expect(details.content).not.toContain(">Wave<");
        expect(details.content).not.toContain(">Jumps<");
        expect(details.content).not.toContain(">Points<");
        expect(details.content).not.toContain("is-multi-wave");
        expect(details.content).not.toContain("has-goals");
        expect(details.content.replace(/<colgroup>.*?<\/colgroup>/gs, "")).not.toContain("style=");
    });

    it("renders multi-wave Core SEASON POINTS table with is-multi-wave wrapper and no standalone stats line", () => {
        const multiWaveState: SiteState = {
            metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
            telemetry: {
                portals: {},
                shards: {
                    1: { history: [{ action: "spawn", portalId: 1, moveTime: BASE_START_MS }] },
                },
            },
            analysis: {
                scores: {
                    raw: { RES: 20, ENL: 8 },
                    season: { RES: 60.5, ENL: 39.5 },
                    contributingWaves: { RES: [2] },
                },
                statistics: { telemetry: { shards: { moving: 6, nonMoving: 1 }, links: 12, paths: 8 } },
                waves: {
                    1: {
                        points: { goals: { RES: 5, ENL: 5 }, jumps: { RES: 1, ENL: 2 }, total: { RES: 6, ENL: 7 } },
                        shardJumpWindows: [{ scheduledStart: BASE_START_MS, actualEnd: BASE_START_MS + 1000, windowNumber: 1, actionCount: 2 }],
                        statistics: { telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 4, paths: 3 } },
                    },
                    2: {
                        points: { goals: { RES: 10, ENL: 0 }, jumps: { RES: 4, ENL: 1 }, total: { RES: 14, ENL: 1 } },
                        shardJumpWindows: [{ scheduledStart: BASE_START_MS + 3_600_000, actualEnd: BASE_START_MS + 3_601_000, windowNumber: 1, actionCount: 5 }],
                        statistics: { telemetry: { shards: { moving: 3, nonMoving: 1 }, links: 8, paths: 5 } },
                    },
                },
            },
        };

        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(2, true),
            eventTypeLabel: "Anomaly",
            siteState: multiWaveState,
            nowMs: BASE_START_MS + 10_000_000,
        });

        expect(details.content).not.toContain("All waves:");
        expect(details.content).not.toContain("details-panel-stats");
        expect(details.content).toContain("details-scoring-wrapper is-multi-wave has-goals");
        expect(details.content).toContain(">Score<");
        expect(details.content).toContain(">Season Points<");
    });

    it("dispatches unscored sites to SiteJumpsTable with Total Jumps label and jumps tooltips", () => {
        const jumpOnlyState: SiteState = {
            metadata: { siteId: "2026-apollo-helsinki", seasonId: "2026-apollo", lastUpdated: 0 },
            analysis: {
                statistics: {
                    telemetry: {
                        shards: { moving: 2, nonMoving: 0 },
                        links: 2,
                        paths: 2,
                        jumps: { ENL: 8, RES: 12 },
                    },
                },
                waves: {
                    1: {
                        shardJumpWindows: [{ scheduledStart: BASE_START_MS, actualEnd: BASE_START_MS + 1000, windowNumber: 1, actionCount: 2 }],
                        statistics: {
                            telemetry: {
                                shards: { moving: 2, nonMoving: 0 },
                                links: 2,
                                paths: 2,
                                jumps: { ENL: 8, RES: 12 },
                            },
                        },
                    },
                },
            },
        };

        const details = renderSiteDetails({
            seasonMetadata: SEASON_METADATA,
            siteConfig: createSiteConfig(1, false),
            eventTypeLabel: "Anomaly",
            siteState: jumpOnlyState,
            nowMs: BASE_START_MS + 10_000_000,
        });

        expect(details.content).toContain(">Total Jumps<");
        expect(details.content).toContain('data-tooltip-type="jumps"');
        expect(details.content).not.toContain(">Score<");
    });

    it("escapes site names and season labels in title while preserving the line break", () => {
        const evilConfig = createSiteConfig(1, false);
        evilConfig.geocode.name = `St. Mary's <script> & "Park"`;

        const details = renderSiteDetails({
            seasonMetadata: { ...SEASON_METADATA, name: "A&B" },
            siteConfig: evilConfig,
            eventTypeLabel: "Custom <Event>",
            nowMs: BASE_START_MS - 1_800_000,
        });

        expect(details.title).toBe(
            "A&amp;B Custom &lt;Event&gt;<br/>St. Mary&#39;s &lt;script&gt; &amp; &quot;Park&quot;",
        );
        expect(details.title).not.toContain("<script>");
    });
});
