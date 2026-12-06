import { describe, expect, it } from "vitest";
import type { SiteState } from "@ingress-shards/ingress-events-core";
import { renderInlineScores, resolveSiteOutcome, resolveSiteScores } from "./siteScores.js";

const createSiteState = (analysis?: SiteState["analysis"]): SiteState => ({
    metadata: {
        siteId: "2026-apollo-helsinki",
        seasonId: "2026-apollo",
        lastUpdated: 1_780_315_200_000,
    },
    ...(analysis !== undefined && { analysis }),
});

describe("siteScores", () => {
    it("returns undefined when analysis is missing or no jump windows and zero scores exist", () => {
        expect(resolveSiteScores(undefined)).toBeUndefined();
        expect(resolveSiteScores(createSiteState())).toBeUndefined();
        expect(
            resolveSiteScores(
                createSiteState({
                    waves: {
                        1: {
                            points: {},
                            shardJumpWindows: [],
                        },
                    },
                }),
            ),
        ).toBeUndefined();
    });

    it("prefers seasonPointsResult.points over wave totals", () => {
        const state = createSiteState({
            seasonPointsResult: {
                points: { RES: 64.54, ENL: 35.46 },
                contributingWaves: { RES: [1, 2], ENL: [1, 2] },
            },
            waves: {
                1: {
                    points: { total: { RES: 10, ENL: 2 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 2 }],
                },
            },
        });

        expect(resolveSiteScores(state)).toEqual({ RES: 64.54, ENL: 35.46 });
        expect(renderInlineScores(resolveSiteScores(state)!, "full")).toBe(
            '<span class="details-score faction-res">RES: 64.5</span> <span class="details-score faction-enl">ENL: 35.5</span>',
        );
    });

    it("sums wave totals across multiple waves and includes Machina only when positive", () => {
        const withoutMac = createSiteState({
            waves: {
                1: {
                    points: { total: { RES: 3, ENL: 5, MAC: 0 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 1 }],
                },
                2: {
                    points: { total: { RES: 4, ENL: 2 } },
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, jumpNumber: 1, actionCount: 1 }],
                },
            },
        });

        expect(resolveSiteScores(withoutMac)).toEqual({ RES: 7, ENL: 7 });

        const withMac = createSiteState({
            waves: {
                1: {
                    points: { total: { RES: 2, ENL: 5, MAC: 3 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 1 }],
                },
            },
        });

        expect(resolveSiteScores(withMac)).toEqual({ RES: 2, ENL: 5, MAC: 3 });
    });

    it("returns zero scores when jump windows were observed with no points", () => {
        const zeroJumpState = createSiteState({
            waves: {
                1: {
                    points: { total: { RES: 0, ENL: 0 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 1 }],
                },
            },
        });

        expect(resolveSiteScores(zeroJumpState)).toEqual({ RES: 0, ENL: 0 });
        expect(resolveSiteOutcome(zeroJumpState)).toBe("NONE");
    });

    it("resolves RES, ENL, TIE, and NONE outcomes", () => {
        const resWin = createSiteState({
            seasonPointsResult: { points: { RES: 60, ENL: 40 } },
            waves: {},
        });
        const enlWin = createSiteState({
            seasonPointsResult: { points: { RES: 30, ENL: 70 } },
            waves: {},
        });
        const tie = createSiteState({
            seasonPointsResult: { points: { RES: 50, ENL: 50 } },
            waves: {},
        });

        expect(resolveSiteOutcome(resWin)).toBe("RES");
        expect(resolveSiteOutcome(enlWin)).toBe("ENL");
        expect(resolveSiteOutcome(tie)).toBe("TIE");
        expect(resolveSiteOutcome(undefined)).toBe("NONE");
    });

    it("renders simple and full inline score HTML without inline styles", () => {
        const simple = renderInlineScores({ RES: 12, ENL: 8 }, "simple");
        const simpleWithMac = renderInlineScores({ RES: 12, ENL: 8, MAC: 2 }, "simple");
        const fullWithMac = renderInlineScores({ RES: 12, ENL: 8, MAC: 2 }, "full");

        expect(simple).toBe(
            '<span class="details-score faction-res">12</span>:<span class="details-score faction-enl">8</span>',
        );
        expect(simpleWithMac).toBe(
            '<span class="details-score faction-res">12</span>:<span class="details-score faction-enl">8</span>:<span class="details-score faction-mac">2</span>',
        );
        expect(fullWithMac).toBe(
            '<span class="details-score faction-res">RES: 12</span> <span class="details-score faction-enl">ENL: 8</span> <span class="details-score faction-mac">MAC: 2</span>',
        );
        expect(simpleWithMac).not.toContain("style=");
        expect(fullWithMac).not.toContain("style=");
    });
});
