import { roundToDecimalPlaces, type FactionPoints, type SiteState } from "@ingress-shards/ingress-events-core";

export type SiteOutcome = "RES" | "ENL" | "TIE" | "NONE";

/**
 * Resolves total faction scores for a site directly from `SiteState.analysis`.
 * Prefers `seasonPointsResult.points` when present, otherwise sums wave totals.
 * Returns `undefined` when no shard jump windows or scores exist.
 */
export function resolveSiteScores(siteState?: SiteState): FactionPoints | undefined {
    const analysis = siteState?.analysis;
    if (!analysis) return undefined;

    if (analysis.seasonPointsResult?.points) {
        return analysis.seasonPointsResult.points;
    }

    let res = 0;
    let enl = 0;
    let mac = 0;
    let hasJumpWindows = false;

    for (const wave of Object.values(analysis.waves ?? {})) {
        if (wave.shardJumpWindows.length > 0) {
            hasJumpWindows = true;
        }
        res += wave.points?.total?.RES ?? 0;
        enl += wave.points?.total?.ENL ?? 0;
        mac += wave.points?.total?.MAC ?? 0;
    }

    if (!hasJumpWindows && res === 0 && enl === 0 && mac === 0) {
        return undefined;
    }

    return {
        RES: res,
        ENL: enl,
        ...(mac > 0 && { MAC: mac }),
    };
}

/**
 * Derives the display outcome classification for a site marker from its analyzed scores.
 */
export function resolveSiteOutcome(siteState?: SiteState): SiteOutcome {
    const scores = resolveSiteScores(siteState);
    if (!scores) return "NONE";

    const res = scores.RES ?? 0;
    const enl = scores.ENL ?? 0;
    if (res > enl) return "RES";
    if (enl > res) return "ENL";
    if (res > 0 || enl > 0) return "TIE";
    return "NONE";
}

/**
 * Renders inline faction score spans using Core `.faction-*` CSS classes (zero inline styles).
 */
export function renderInlineScores(scores: FactionPoints, style: "simple" | "full"): string {
    const res = roundToDecimalPlaces(scores.RES ?? 0, 1);
    const enl = roundToDecimalPlaces(scores.ENL ?? 0, 1);
    const mac = roundToDecimalPlaces(scores.MAC ?? 0, 1);

    if (style === "simple") {
        let html = `<span class="details-score faction-res">${res}</span>:<span class="details-score faction-enl">${enl}</span>`;
        if (mac > 0) {
            html += `:<span class="details-score faction-mac">${mac}</span>`;
        }
        return html;
    }

    let html = `<span class="details-score faction-res">RES: ${res}</span> <span class="details-score faction-enl">ENL: ${enl}</span>`;
    if (mac > 0) {
        html += ` <span class="details-score faction-mac">MAC: ${mac}</span>`;
    }
    return html;
}
