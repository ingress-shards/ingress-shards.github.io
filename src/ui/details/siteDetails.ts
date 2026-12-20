import { instant as nowInstant } from "temporal-polyfill/fns/Now";
import {
    MS_PER_MINUTE,
    escapeHtml,
    formatDate,
    formatDuration,
    renderFlagIcon,
    renderOrnamentIcon,
    renderSiteSummaryTable,
    type SeasonMetadata,
    type ShardScoringConfig,
    type SiteConfig,
    type SiteState,
} from "@ingress-shards/ingress-events-core";
import type { DetailsPanelContent } from "./DetailsPanel.js";

export interface RenderSiteDetailsOptions {
    seasonMetadata?: SeasonMetadata | undefined;
    siteConfig: SiteConfig;
    eventTypeLabel: string;
    siteState?: SiteState | undefined;
    scoring?: ShardScoringConfig | undefined;
    nowMs?: number | undefined;
}

const CALENDAR_ICON_SVG =
    '<svg class="details-meta-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="2" y="3" width="12" height="11" rx="1.5" />' +
    '<line x1="2" y1="6.5" x2="14" y2="6.5" />' +
    '<line x1="5" y1="1.5" x2="5" y2="4" />' +
    '<line x1="11" y1="1.5" x2="11" y2="4" />' +
    "</svg>";

/**
 * Parses a positive 1-based wave number from a route segment like `"wave-2"`.
 */
export function parseWaveNumber(waveId?: string): number | undefined {
    if (!waveId) return undefined;
    const match = /^wave-(\d+)$/.exec(waveId);
    if (!match) return undefined;
    const num = Number(match[1]);
    return Number.isInteger(num) && num >= 1 ? num : undefined;
}

export function countOrnamentedPortals(siteState?: SiteState): number {
    let count = 0;
    for (const portal of Object.values(siteState?.telemetry?.portals ?? {})) {
        if (portal.history?.some((entry) => "ornId" in entry && Boolean(entry.ornId))) {
            count += 1;
        }
    }
    return count;
}

/**
 * Renders the DetailsPanel title, flag, date/ornament metadata row, and Core SiteSummaryTable for a site.
 */
export function renderSiteDetails({
    seasonMetadata,
    siteConfig,
    eventTypeLabel,
    siteState,
    scoring,
    nowMs = nowInstant().epochMilliseconds,
}: RenderSiteDetailsOptions): DetailsPanelContent {
    const startMs = siteConfig.timeline.start;
    const endMs = startMs + siteConfig.timeline.activeDurationMinutes * MS_PER_MINUTE;
    const timeZone = siteConfig.geocode.timeZone ?? "UTC";

    let countdownSuffix = "";
    if (nowMs < startMs) {
        countdownSuffix = ` (Starts in ${formatDuration(nowMs, startMs, "long")})`;
    } else if (nowMs <= endMs) {
        countdownSuffix = ` (Active: ${formatDuration(nowMs, endMs, "long")} remaining)`;
    }

    const dateHtml = `<span class="details-meta-date" title="Date">${CALENDAR_ICON_SVG}<span>${formatDate(startMs, timeZone)}${countdownSuffix}</span></span>`;
    const ornamentCount = countOrnamentedPortals(siteState);
    const ornamentsHtml = ornamentCount > 0
        ? `<span class="details-meta-ornaments" title="Ornamented Portals">${renderOrnamentIcon()}<span>${ornamentCount}</span></span>`
        : "";

    let content = `<div class="details-panel-meta">${dateHtml}${ornamentsHtml}</div>`;

    const isMultiWave = siteConfig.timeline.shards.length > 1;
    const hasGoals = (siteConfig.timeline.targets?.length ?? 0) > 0;
    const scoringTableHtml = renderSiteSummaryTable(siteConfig, siteState, scoring);
    if (scoringTableHtml) {
        const multiWaveClass = isMultiWave ? " is-multi-wave" : "";
        const goalsClass = hasGoals ? " has-goals" : "";
        content += `<div class="details-scoring-wrapper${multiWaveClass}${goalsClass}">${scoringTableHtml}</div>`;
    }

    const seasonPrefix = seasonMetadata?.name ? `${escapeHtml(seasonMetadata.name)} ` : "";
    return {
        title: `${seasonPrefix}${escapeHtml(eventTypeLabel)}<br/>${escapeHtml(siteConfig.geocode.name)}`,
        flagHtml: renderFlagIcon(siteConfig.geocode.countryCode),
        content,
    };
}
