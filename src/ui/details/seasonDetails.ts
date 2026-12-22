import {
    escapeHtml,
    getSiteScore,
    renderFlagIcon,
    sumFactionTotals,
    type EventMetadata,
    type SeasonId,
    type SeasonMetadata,
    type SiteConfig,
    type SiteState,
    type SiteStateMap,
} from "@ingress-shards/ingress-events-core";
import { CUSTOM_SEASON_ID } from "../../data/SeasonDataStore.js";
import { toSiteNavId } from "../../routing/Router.js";
import type { DetailsPanelContent } from "./DetailsPanel.js";
import { countOrnamentedPortals } from "./siteDetails.js";
import { resolveSiteJumps } from "./siteScores.js";

export interface RenderSeasonDetailsOptions {
    seasonId: SeasonId;
    seasonMetadata?: SeasonMetadata | undefined;
    sites: SiteConfig[];
    siteStates: SiteStateMap;
    eventBrands: Record<string, EventMetadata>;
    reviewYears?: readonly number[];
}

function formatSeasonTitle(seasonMetadata: SeasonMetadata, reviewYears: readonly number[]): string {
    const label = escapeHtml(`${seasonMetadata.name} Season`);
    const nameHtml = seasonMetadata.overviewUrl
        ? `<a href="${seasonMetadata.overviewUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;

    if (!seasonMetadata.year) {
        return nameHtml;
    }

    const year = seasonMetadata.year;
    const yearHtml = reviewYears.includes(year)
        ? `<a href="review/${year}/" target="_blank" rel="noopener noreferrer">${year}</a>`
        : String(year);

    return `${nameHtml} (${yearHtml})`;
}

function hasSiteData(siteState: SiteState | undefined, hasScores: boolean): boolean {
    if (hasScores) return true;
    if (countOrnamentedPortals(siteState) > 0) return true;
    return Object.keys(siteState?.telemetry?.shards ?? {}).length > 0;
}

function renderEventTypeSitesTable(
    seasonId: SeasonId,
    groupSites: SiteConfig[],
    siteStates: SiteStateMap,
): string {
    const resolved = groupSites.map((site) => {
        const siteId = site.geocode.id;
        const siteState = siteStates[siteId];
        const scores = getSiteScore(siteState);
        const jumps = resolveSiteJumps(siteState);
        return { site, siteId, siteState, scores, jumps };
    });

    const hasAnyScores = resolved.some((entry) => entry.scores !== undefined);
    const hasAnyJumps = !hasAnyScores && resolved.some((entry) => entry.jumps !== undefined);
    const isJumpsMode = !hasAnyScores && hasAnyJumps;
    const getValues = (entry: (typeof resolved)[number]) => (isJumpsMode ? entry.jumps : entry.scores);

    const hasMachina = resolved.some((entry) => (getValues(entry)?.MAC ?? 0) > 0);
    const hasAnyValues = hasAnyScores || hasAnyJumps;
    const totals = sumFactionTotals(resolved.map(getValues));

    const rowsHtml = resolved.map((entry) => {
        const { site, siteId, siteState } = entry;
        const values = getValues(entry);
        const flag = renderFlagIcon(site.geocode.countryCode);
        const siteNavId = toSiteNavId(seasonId, siteId);
        const interactive = hasSiteData(siteState, values !== undefined);
        const safeSiteName = escapeHtml(site.geocode.name);
        const rowAttrs = interactive
            ? `class="season-site-row nav-item" data-route="#/${seasonId}/${siteNavId}" data-site-id="${siteId}"`
            : 'class="season-site-row is-disabled"';
        const enlCell = values ? String(values.ENL) : "-";
        const resCell = values ? String(values.RES) : "-";
        const macCell = hasMachina ? `<td>${values ? String(values.MAC ?? 0) : "-"}</td>` : "";

        return `<tr ${rowAttrs}><td class="season-site-name">${flag} ${safeSiteName}</td><td>${enlCell}</td><td>${resCell}</td>${macCell}</tr>`;
    }).join("");

    const totalColumns = hasMachina ? 4 : 3;
    const totalLabel = isJumpsMode ? "Total Jumps" : "Total";
    const macTotalCell = hasMachina ? `<td class="faction-mac font-bold">${totals.MAC ?? 0}</td>` : "";
    const footerHtml = hasAnyValues
        ? `<tfoot><tr class="scoring-footer-divider" aria-hidden="true"><td colspan="${totalColumns}"></td></tr><tr><td>${totalLabel}</td><td class="faction-enl font-bold">${totals.ENL}</td><td class="faction-res font-bold">${totals.RES}</td>${macTotalCell}</tr></tfoot>`
        : "";

    return `<table class="scoring-table season-sites-table"><colgroup><col /><col class="faction-enl-bg" /><col class="faction-res-bg" />${hasMachina ? '<col class="faction-mac-bg" />' : ""}</colgroup><thead><tr><th></th><th class="faction-enl">ENL</th><th class="faction-res">RES</th>${hasMachina ? '<th class="faction-mac">MAC</th>' : ""}</tr></thead><tbody>${rowsHtml}</tbody>${footerHtml}</table>`;
}

function renderSitesByEventType(
    seasonId: SeasonId,
    sites: SiteConfig[],
    siteStates: SiteStateMap,
    eventBrands: Record<string, EventMetadata>,
): string {
    const sitesByType = new Map<string, SiteConfig[]>();
    for (const site of sites) {
        const eventType = site.geocode.eventType || "UNKNOWN";
        const group = sitesByType.get(eventType) ?? [];
        group.push(site);
        sitesByType.set(eventType, group);
    }

    let html = '<div class="series-sites-list">';
    for (const [eventType, brand] of Object.entries(eventBrands)) {
        const groupSites = sitesByType.get(eventType);
        if (!groupSites || groupSites.length === 0) continue;

        html += `<h4 class="group-header group-toggle"><span class="toggle-icon">▶</span> ${groupSites.length} ${escapeHtml(brand.label)} Sites</h4>`;
        html += `<div class="group-list collapsed-group">${renderEventTypeSitesTable(seasonId, groupSites, siteStates)}</div>`;
    }
    html += "</div>";
    return html;
}

/**
 * Renders the DetailsPanel season header, custom upload control, and collapsible scoring-styled site tables.
 */
export function renderSeasonDetails({
    seasonId,
    seasonMetadata,
    sites,
    siteStates,
    eventBrands,
    reviewYears = [],
}: RenderSeasonDetailsOptions): DetailsPanelContent {
    if (seasonId === CUSTOM_SEASON_ID) {
        let content = `<div class="details-custom-upload"><input id="${CUSTOM_SEASON_ID}-file-input" class="series" type="file" accept="application/json" /></div>`;
        if (sites.length > 0) {
            content += renderSitesByEventType(seasonId, sites, siteStates, eventBrands);
        }
        return {
            title: "Custom Season Details",
            flagHtml: "",
            content,
            footer: sites.length > 0 ? "Select a specific site for details." : "",
        };
    }

    if (!seasonMetadata || sites.length === 0) {
        return {
            title: seasonMetadata ? formatSeasonTitle(seasonMetadata, reviewYears) : "Details",
            flagHtml: "",
            content: "<p><em>Season information not available.</em></p>",
            footer: "",
        };
    }

    return {
        title: formatSeasonTitle(seasonMetadata, reviewYears),
        flagHtml: "",
        content: renderSitesByEventType(seasonId, sites, siteStates, eventBrands),
        footer: "Select a specific site for details.",
    };
}
