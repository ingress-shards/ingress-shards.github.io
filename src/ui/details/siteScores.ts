import { getSiteScore, type FactionPoints, type SiteState } from "@ingress-shards/ingress-events-core";

export type SiteOutcome = "RES" | "ENL" | "TIE" | "NONE";

/**
 * Resolves physical faction jump counts for an unscored site when jumps or jump windows exist.
 * Returns `undefined` for scored sites, missing analysis, or pre-event sites without jump activity.
 */
export function resolveSiteJumps(siteState?: SiteState): FactionPoints | undefined {
    if (getSiteScore(siteState) !== undefined) return undefined;
    const analysis = siteState?.analysis;
    if (!analysis) return undefined;

    const jumps = analysis.statistics?.telemetry.jumps;
    const res = jumps?.RES ?? 0;
    const enl = jumps?.ENL ?? 0;
    const mac = jumps?.MAC ?? 0;
    const hasJumps = res > 0 || enl > 0 || mac > 0;
    const hasJumpWindows = Object.values(analysis.waves ?? {}).some(
        (wave) => wave.shardJumpWindows.length > 0,
    );
    if (!hasJumps && !hasJumpWindows) return undefined;

    return {
        RES: res,
        ENL: enl,
        ...(mac > 0 && { MAC: mac }),
    };
}

/**
 * Derives the display outcome classification for a site marker from its analysed scores.
 */
export function resolveSiteOutcome(siteState?: SiteState): SiteOutcome {
    const scores = getSiteScore(siteState);
    if (!scores) return "NONE";

    const res = scores.RES;
    const enl = scores.ENL;
    if (res > enl) return "RES";
    if (enl > res) return "ENL";
    if (res > 0 || enl > 0) return "TIE";
    return "NONE";
}

/**
 * Renders inline faction score spans using Core `.faction-*` CSS classes (zero inline styles).
 */
export function renderInlineScores(scores: FactionPoints, style: "simple" | "full"): string {
    const res = scores.RES;
    const enl = scores.ENL;
    const mac = scores.MAC ?? 0;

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
