import { describe, expect, it } from "vitest";
import type { SiteState } from "@ingress-shards/ingress-events-core";
import { renderInlineScores, resolveSiteJumps, resolveSiteOutcome } from "./siteScores.js";

const createSiteState = (analysis?: SiteState["analysis"]): SiteState => ({
    metadata: {
        siteId: "2026-apollo-helsinki",
        seasonId: "2026-apollo",
        lastUpdated: 1_780_315_200_000,
    },
    ...(analysis !== undefined && { analysis }),
});

describe("siteScores", () => {
    it("resolves physical jumps only for unscored sites with jumps or observed jump windows", () => {
        expect(resolveSiteJumps(undefined)).toBeUndefined();
        expect(resolveSiteJumps(createSiteState())).toBeUndefined();
        expect(
            resolveSiteJumps(
                createSiteState({
                    waves: { 1: { shardJumpWindows: [] } },
                }),
            ),
        ).toBeUndefined();

        const scored = createSiteState({
            scores: { raw: { RES: 4, ENL: 2 } },
            statistics: {
                telemetry: {
                    shards: { moving: 1, nonMoving: 0 },
                    links: 2,
                    paths: 1,
                    jumps: { RES: 4, ENL: 2 },
                },
            },
            waves: {},
        });
        expect(resolveSiteJumps(scored)).toBeUndefined();

        const unscoredWithMac = createSiteState({
            statistics: {
                telemetry: {
                    shards: { moving: 3, nonMoving: 0 },
                    links: 5,
                    paths: 4,
                    jumps: { RES: 7, ENL: 11, MAC: 2 },
                },
            },
            waves: {
                1: { shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }] },
            },
        });
        expect(resolveSiteJumps(unscoredWithMac)).toEqual({ RES: 7, ENL: 11, MAC: 2 });
        expect(resolveSiteOutcome(unscoredWithMac)).toBe("NONE");

        const unscoredZeroJumpsObserved = createSiteState({
            waves: {
                1: { shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }] },
            },
        });
        expect(resolveSiteJumps(unscoredZeroJumpsObserved)).toEqual({ RES: 0, ENL: 0 });
    });

    it("resolves RES, ENL, TIE, and NONE outcomes from Core getSiteScore", () => {
        const seasonOverridesRaw = createSiteState({
            scores: { raw: { RES: 10, ENL: 2 }, season: { RES: 35.5, ENL: 64.5 } },
            waves: {},
        });
        const resWin = createSiteState({
            scores: { raw: { RES: 60, ENL: 40 } },
            waves: {},
        });
        const enlWin = createSiteState({
            scores: { raw: { RES: 30, ENL: 70 } },
            waves: {},
        });
        const tie = createSiteState({
            scores: { raw: { RES: 50, ENL: 50 } },
            waves: {},
        });
        const zeroScore = createSiteState({
            scores: { raw: { RES: 0, ENL: 0 } },
            waves: {
                1: { shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 1 }] },
            },
        });

        expect(resolveSiteOutcome(seasonOverridesRaw)).toBe("ENL");
        expect(resolveSiteOutcome(resWin)).toBe("RES");
        expect(resolveSiteOutcome(enlWin)).toBe("ENL");
        expect(resolveSiteOutcome(tie)).toBe("TIE");
        expect(resolveSiteOutcome(zeroScore)).toBe("NONE");
        expect(resolveSiteOutcome(undefined)).toBe("NONE");
    });

    it("renders simple and full inline score HTML without re-rounding or inline styles", () => {
        const simple = renderInlineScores({ RES: 12, ENL: 8 }, "simple");
        const simpleWithMac = renderInlineScores({ RES: 12, ENL: 8, MAC: 2 }, "simple");
        const fullWithMac = renderInlineScores({ RES: 12.25, ENL: 8.75, MAC: 2 }, "full");

        expect(simple).toBe(
            '<span class="details-score faction-res">12</span>:<span class="details-score faction-enl">8</span>',
        );
        expect(simpleWithMac).toBe(
            '<span class="details-score faction-res">12</span>:<span class="details-score faction-enl">8</span>:<span class="details-score faction-mac">2</span>',
        );
        expect(fullWithMac).toBe(
            '<span class="details-score faction-res">RES: 12.25</span> <span class="details-score faction-enl">ENL: 8.75</span> <span class="details-score faction-mac">MAC: 2</span>',
        );
        expect(simpleWithMac).not.toContain("style=");
        expect(fullWithMac).not.toContain("style=");
    });
});
