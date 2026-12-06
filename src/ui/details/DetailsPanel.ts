import * as L from "leaflet";
import {
    bindTooltips,
    createGoalScoringTooltipResolver,
    createLinkScoringTooltipResolver,
    createWaveTooltipResolver,
    type ConfigRegistry,
    type SiteId,
} from "@ingress-shards/ingress-events-core";
import { CUSTOM_SEASON_ID, type SeasonDataStore } from "../../data/SeasonDataStore.js";
import type { Router } from "../../routing/Router.js";
import type { MapState, ViewState } from "../../state/MapState.js";
import { bindDetailsPanelInteractions } from "./detailsInteractions.js";
import { renderSeasonDetails } from "./seasonDetails.js";
import { parseWaveNumber, renderSiteDetails } from "./siteDetails.js";
import { animatePanelCollapse, type PanelCollapseAnimation } from "./panelAnimation.js";

export interface DetailsPanelContent {
    title?: string;
    content: string;
    footer?: string;
    flagHtml?: string;
}

export interface DetailsPanelOptions extends L.ControlOptions {
    title?: string;
    collapsed?: boolean;
}

export interface DetailsPanelDependencies {
    configRegistry: ConfigRegistry;
    dataStore: SeasonDataStore;
    mapState: MapState;
    router: Router;
    onCustomFileChange?: (event: Event) => Promise<void> | void;
}

const DEFAULT_CONTENT = "Select a season or site to view details.";

/**
 * Autonomous Leaflet control rendering season and site details in response to `MapState`.
 */
export class DetailsPanel extends L.Control {
    private readonly defaultTitle: string;
    private isCollapsed: boolean;
    private renderSequence = 0;
    private map?: L.Map;
    private container?: HTMLDivElement;
    private flagContainer?: HTMLDivElement;
    private titleElement?: HTMLDivElement;
    private toggleButton?: HTMLButtonElement;
    private contentElement?: HTMLDivElement;
    private footerElement?: HTMLDivElement;
    private unsubscribeView?: () => void;
    private unbindTooltips?: () => void;
    private unbindInteractions?: () => void;
    private activeAnimation?: PanelCollapseAnimation;
    private renderedSeasonId?: string;
    private renderedSiteId?: string;

    constructor(private readonly deps: DetailsPanelDependencies, options?: DetailsPanelOptions) {
        super({ position: "bottomright", ...options });
        this.defaultTitle = options?.title ?? "Details";
        this.isCollapsed = options?.collapsed ?? false;
    }

    public override onAdd(map: L.Map): HTMLElement {
        this.map = map;
        const container = L.DomUtil.create("div", "leaflet-details-panel") as HTMLDivElement;
        if (this.isCollapsed) container.classList.add("collapsed");
        const header = L.DomUtil.create("div", "details-panel-header", container);
        this.flagContainer = L.DomUtil.create("div", "details-panel-flag", header) as HTMLDivElement;
        this.titleElement = L.DomUtil.create("div", "details-panel-title", header) as HTMLDivElement;
        this.titleElement.innerHTML = `<h4>${this.defaultTitle}</h4>`;

        const toggleButton = L.DomUtil.create("button", "details-panel-toggle", header) as HTMLButtonElement;
        toggleButton.type = "button";
        toggleButton.setAttribute("aria-expanded", String(!this.isCollapsed));
        toggleButton.textContent = this.isCollapsed ? "➕" : "➖";

        this.contentElement = L.DomUtil.create("div", "details-panel-content", container) as HTMLDivElement;
        this.contentElement.textContent = DEFAULT_CONTENT;
        this.footerElement = L.DomUtil.create("div", "details-panel-footer", container) as HTMLDivElement;

        const getSiteState = (siteId: SiteId) => {
            const seasonId = this.deps.configRegistry.getSiteConfig(siteId)?.seasonId ?? this.deps.mapState.getView().seasonId;
            return seasonId ? this.deps.dataStore.getSiteState(seasonId, siteId) : undefined;
        };
        this.unbindTooltips = bindTooltips({
            wave: createWaveTooltipResolver(this.deps.configRegistry, getSiteState),
            goals: createGoalScoringTooltipResolver(this.deps.configRegistry, getSiteState),
            links: createLinkScoringTooltipResolver(this.deps.configRegistry, getSiteState),
        }, container);

        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.disableScrollPropagation(container);
        L.DomEvent.on(toggleButton, "click", this.handleToggleClick, this);
        this.unbindInteractions = bindDetailsPanelInteractions(container, this.deps);

        this.container = container;
        this.toggleButton = toggleButton;
        this.unsubscribeView = this.deps.mapState.subscribeView((view) => { void this.handleViewChange(view); });
        return container;
    }

    public override onRemove(): void {
        this.activeAnimation?.cancel();
        this.activeAnimation = undefined;
        this.unsubscribeView?.();
        this.unbindTooltips?.();
        this.unbindInteractions?.();
        if (this.toggleButton) L.DomEvent.off(this.toggleButton, "click", this.handleToggleClick, this);
        this.unsubscribeView = this.unbindTooltips = this.unbindInteractions = undefined;
        this.renderedSeasonId = this.renderedSiteId = undefined;
        this.map = this.container = this.flagContainer = this.titleElement = this.toggleButton = this.contentElement = this.footerElement = undefined;
    }

    private update({ title = this.defaultTitle, content = "", footer = "", flagHtml = "" }: DetailsPanelContent): void {
        if (!this.flagContainer || !this.titleElement || !this.contentElement || !this.footerElement) return;
        this.activeAnimation?.cancel();
        this.activeAnimation = undefined;
        this.container?.classList.toggle("collapsed", this.isCollapsed);
        this.flagContainer.innerHTML = flagHtml;
        this.titleElement.innerHTML = `<h4>${title}</h4>`;
        this.contentElement.innerHTML = content;
        this.footerElement.innerHTML = `${footer}<div class="app-version"><a href="https://github.com/ingress-shards/ingress-shards.github.io/releases" target="ism-releases" rel="noopener noreferrer">v${__APP_VERSION__}</a></div>`;
    }

    private setActiveWave(waveNumber?: number): void {
        const rows = this.contentElement?.querySelectorAll<HTMLTableRowElement>("table.scoring-table tbody tr");
        rows?.forEach((row) => {
            const waveCell = row.querySelector<HTMLElement>('td[data-tooltip-type="wave"][data-wave]');
            const isMatch = waveNumber !== undefined && Number(waveCell?.dataset.wave) === waveNumber;
            row.classList.toggle("is-active-wave", isMatch);
        });
    }

    private clear(): void {
        this.renderedSeasonId = this.renderedSiteId = undefined;
        this.update({ title: this.defaultTitle, content: DEFAULT_CONTENT });
    }

    private readonly handleToggleClick = (event: Event): void => {
        L.DomEvent.stopPropagation(event);
        this.isCollapsed = !this.isCollapsed;
        if (this.container) {
            const bodyElements = [this.contentElement, this.footerElement].filter(
                (element): element is HTMLDivElement => Boolean(element),
            );
            this.activeAnimation = animatePanelCollapse(
                this.container,
                bodyElements,
                this.isCollapsed,
                this.activeAnimation,
                () => { this.activeAnimation = undefined; },
            );
        }
        if (this.toggleButton) {
            this.toggleButton.textContent = this.isCollapsed ? "➕" : "➖";
            this.toggleButton.setAttribute("aria-expanded", String(!this.isCollapsed));
        }
    };

    private async handleViewChange(view: ViewState): Promise<void> {
        const sequence = ++this.renderSequence;
        if (
            view.seasonId !== CUSTOM_SEASON_ID
            && view.siteId !== undefined
            && view.seasonId === this.renderedSeasonId
            && view.siteId === this.renderedSiteId
        ) {
            this.setActiveWave(parseWaveNumber(view.waveId));
            return;
        }
        if (!view.seasonId) { this.clear(); return; }
        try {
            const siteStates = await this.deps.dataStore.getSeasonData(view.seasonId);
            if (sequence !== this.renderSequence || !this.map) return;
            if (view.siteId) {
                const siteConfig = this.deps.configRegistry.getSiteConfig(view.siteId);
                if (!siteConfig) { this.clear(); return; }
                const waveNumber = parseWaveNumber(view.waveId);
                const eventTypeLabel = this.deps.configRegistry.blueprints.events[siteConfig.geocode.eventType]?.label ?? siteConfig.geocode.eventType;
                this.update(renderSiteDetails({
                    seasonMetadata: this.deps.configRegistry.getSeasonMetadata(view.seasonId),
                    siteConfig,
                    eventTypeLabel,
                    siteState: siteStates[view.siteId],
                    scoring: this.deps.configRegistry.getSeasonEvent(view.siteId)?.mechanics.shards?.scoring,
                }));
                this.renderedSeasonId = view.seasonId;
                this.renderedSiteId = view.siteId;
                this.setActiveWave(waveNumber);
                return;
            }
            const reviewYears = typeof __REVIEW_YEARS__ !== "undefined" ? __REVIEW_YEARS__ : [];
            this.update(renderSeasonDetails({
                seasonId: view.seasonId,
                seasonMetadata: this.deps.configRegistry.getSeasonMetadata(view.seasonId),
                sites: this.deps.configRegistry.getSitesForSeason(view.seasonId),
                siteStates,
                eventBrands: this.deps.configRegistry.blueprints.events,
                reviewYears,
            }));
            this.renderedSeasonId = view.seasonId;
            this.renderedSiteId = undefined;
        } catch (error) {
            console.error("Failed to render details panel:", error);
        }
    }
}
