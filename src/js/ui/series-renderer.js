import * as L from "leaflet";
import { addEventInteraction } from "../../ui/touchSupport.js";
import { navigate } from "../../routing/Router.js";
import { resolveSiteJumps, resolveSiteOutcome, renderInlineScores } from "../../ui/details/siteScores.js";
import { getSeasonMetadata, getSeasonGeocode, getSiteData, getAllSeasonIds, CUSTOM_SEASON_ID } from "../../data/SeasonDataStore.js";
import { formatDate, formatDuration, getSiteScore, renderFlagIcon, renderSiteMarker } from "@ingress-shards/ingress-events-core";
import { fromString as zdtFromString, add as zdtAdd, compare as zdtCompare } from "temporal-polyfill/fns/ZonedDateTime";
import { zonedDateTimeISO } from "temporal-polyfill/fns/Now";
import { fromFields as durationFromFields } from "temporal-polyfill/fns/Duration";
import { getBasic } from "temporal-polyfill/fns/Calendar";
import { getConfigRegistry } from "../../config/EventConfig.js";

const seriesLayerCache = new Map();

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'images/markers/marker-icon-2x.png',
    iconUrl: 'images/markers/marker-icon.png',
    shadowUrl: 'images/markers/marker-shadow.png',
});

function isEventActive(site) {
    const durationMins = getConfigRegistry().getSiteActiveDurationMinutes(site.id);

    const startTime = zdtFromString(site.date, getBasic);
    const endTime = zdtAdd(startTime, durationFromFields({ minutes: durationMins }));
    const now = zonedDateTimeISO(site.timezone);

    return zdtCompare(now, startTime) >= 0 && zdtCompare(now, endTime) <= 0;
}

async function renderSeriesLayer(seriesId) {
    const seriesLayer = L.featureGroup();
    seriesLayer._layerType = 'series';
    seriesLayer._seriesId = seriesId;

    const geocode = getSeasonGeocode(seriesId);
    if (!geocode?.sites) {
        return seriesLayer;
    }

    for (const site of Object.values(geocode.sites)) {
        const siteData = await getSiteData(seriesId, site.id);
        const hasFragments = siteData?.fullEvent?.shards?.length > 0;
        const hasOrnaments = Object.values(siteData?.portals || {}).some(p => p.ornamentId);

        const startTime = zdtFromString(site.date, getBasic);
        const now = zonedDateTimeISO(site.timezone);

        let phaseClass;
        let outcome;

        if (hasFragments) {
            // Outcome phase: Shard jump data is available
            outcome = resolveSiteOutcome(siteData);
            phaseClass = `is-phase-outcome outcome-${outcome.toLowerCase()}`;
        } else if (isEventActive(site)) {
            // Active phase: Event is happening now
            phaseClass = 'is-phase-active';
        } else if (zdtCompare(now, startTime) < 0) {
            // Future sites
            if (hasOrnaments) {
                // Discovery phase: Future and information available
                phaseClass = 'is-phase-discovery';
            } else {
                // No data: Future and no information
                phaseClass = 'is-phase-nodata';
            }
        } else {
            // Past sites with no outcome data yet
            phaseClass = 'is-phase-nodata';
        }

        const markerOptions = {
            icon: L.divIcon({
                className: `marker-radar-container ${phaseClass}`,
                iconSize: [25, 41],
                iconAnchor: [12, 41],
                tooltipAnchor: [13, -28],
                html: `
                    ${phaseClass.includes('phase-active') || phaseClass.includes('phase-discovery') ? '<div class="marker-radar-beam"></div>' : ''}
                    ${renderSiteMarker()}
                `
            })
        };

        const latLng = L.latLng(site.lat, site.lng);
        const siteMarker = L.marker(latLng, markerOptions);
        siteMarker._siteId = site.id;

        const flagHtml = renderFlagIcon(site.country_code);
        const remainingTime = zdtCompare(now, startTime) < 0
            ? formatDuration(now.epochMilliseconds, startTime.epochMilliseconds, 'long')
            : null;
        const timeRemainingText = remainingTime ? ` (${remainingTime})` : '';

        const eventDuration = getConfigRegistry().getSiteActiveDurationMinutes(site.id);
        const endTime = zdtAdd(startTime, durationFromFields({ minutes: eventDuration }));
        const completionGraceEnd = zdtAdd(endTime, durationFromFields({ days: 1 }));
        const isComplete = zdtCompare(now, endTime) > 0;
        const isWithinCompletionGrace = zdtCompare(now, completionGraceEnd) <= 0;
        const activeRemaining = zdtCompare(now, startTime) >= 0 && zdtCompare(now, endTime) <= 0
            ? formatDuration(now.epochMilliseconds, endTime.epochMilliseconds, 'long')
            : null;

        let siteTooltip = '';
        if (activeRemaining) {
            siteTooltip += `<strong>Site Active</strong> - ${activeRemaining} remaining<hr />`;
        } else if (isComplete && isWithinCompletionGrace && !hasFragments) {
            siteTooltip += `<strong>Site Complete</strong> - <em>compiling XM telemetry.</em><hr />`;
        }

        siteTooltip += `
            ${flagHtml} <strong>${site.name}</strong><br />
            Date: ${formatDate(site.date, site.timezone)}${timeRemainingText}<br />
            Type: ${getConfigRegistry().blueprints.events[site.eventType].label}<br />`;

        if (siteData) {
            const scores = getSiteScore(siteData);
            const jumps = !scores ? resolveSiteJumps(siteData) : undefined;
            const hasPositiveJumps = Boolean(jumps && (jumps.RES > 0 || jumps.ENL > 0 || (jumps.MAC ?? 0) > 0));
            if (scores) {
                siteTooltip += renderInlineScores(scores, "full");
            } else if (hasPositiveJumps) {
                siteTooltip += `Jumps: ${renderInlineScores(jumps, "full")}`;
            } else if (hasOrnaments) {
                const count = Object.values(siteData.portals || {}).filter(portal => portal.ornamentId).length;
                siteTooltip += `<em>${count} Ornamented Portal${count === 1 ? '' : 's'}</em>`;
            }
            const siteUrl = `#/${seriesId}/${site.id.replace(seriesId + "-", "")}`;
            addEventInteraction(siteMarker, 'click', () => { navigate(siteUrl); });
        } else if (zdtCompare(startTime, now) < 0) {
            siteTooltip += `<em>No data available</em>`;
        }
        siteMarker.bindTooltip(siteTooltip, { permanent: false, direction: 'auto' });
        siteMarker.addTo(seriesLayer);
    }
    return seriesLayer;
}

export function initSeriesLayers() {
    const allSeriesIds = getAllSeasonIds();
    for (const seriesId of allSeriesIds) {
        if (!seriesLayerCache.has(seriesId)) {
            const seriesLayer = L.featureGroup();
            seriesLayer._layerType = 'series';
            seriesLayer._seriesId = seriesId;
            seriesLayerCache.set(seriesId, seriesLayer);
        }
    }
}

export async function updateCustomSeriesLayer(seriesId) {
    return refreshSeriesLayer(seriesId);
}

export async function refreshSeriesLayer(seriesId) {
    const updatedSeriesLayer = await renderSeriesLayer(seriesId);
    const existingSeriesLayer = seriesLayerCache.get(seriesId);
    if (existingSeriesLayer) {
        existingSeriesLayer.clearLayers();
        updatedSeriesLayer.eachLayer(layer => {
            existingSeriesLayer.addLayer(layer);
        });
        return existingSeriesLayer;
    }
    seriesLayerCache.set(seriesId, updatedSeriesLayer);
    return updatedSeriesLayer;
}

export async function getSeriesLayer(seriesId) {
    let layer = seriesLayerCache.get(seriesId);
    if (!layer || layer.getLayers().length === 0) {
        layer = await renderSeriesLayer(seriesId);
        seriesLayerCache.set(seriesId, layer);
    }
    return layer;
}

export function getSeriesControl() {
    let controlLayers = {};
    for (const [seriesId, layer] of seriesLayerCache.entries()) {
        const metadata = getSeasonMetadata(seriesId);
        const seriesLabel = (seriesId === CUSTOM_SEASON_ID || !metadata?.year) ? metadata.name : `${metadata.year}: ${metadata.name}`;
        controlLayers[seriesLabel] = layer;
    }
    return L.control.layers(controlLayers, {}, { collapsed: true, position: "topleft" });
}

function getMarkerBySiteId(seriesLayer, siteId) {
    if (!seriesLayer) return null;

    let foundLayer = null;
    seriesLayer.eachLayer(function (layer) {
        if (!foundLayer && layer instanceof L.Marker && layer._siteId === siteId) {
            foundLayer = layer;
        }
    });
    return foundLayer;
}

export function setHoveredSiteMarker(seriesLayer, previousSiteId, nextSiteId) {
    if (!seriesLayer) return;
    if (previousSiteId && previousSiteId !== nextSiteId) {
        getMarkerBySiteId(seriesLayer, previousSiteId)?.closeTooltip();
    }
    if (nextSiteId) {
        getMarkerBySiteId(seriesLayer, nextSiteId)?.openTooltip();
    }
}