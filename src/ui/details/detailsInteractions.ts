import { CUSTOM_SEASON_ID } from "../../data/SeasonDataStore.js";
import { toSiteNavId, type Router } from "../../routing/Router.js";
import type { MapState } from "../../state/MapState.js";

export interface DetailsPanelInteractionDependencies {
    mapState: Pick<MapState, "getView" | "getHoveredSite" | "setHoveredSite">;
    router: Pick<Router, "navigate">;
    onCustomFileChange?: ((event: Event) => Promise<void> | void) | undefined;
}

/**
 * Binds delegated click, hover, and custom-file change interactions on the DetailsPanel container.
 * Returns an unbind callback that detaches all listeners and clears hover state.
 */
export function bindDetailsPanelInteractions(
    container: HTMLElement,
    deps: DetailsPanelInteractionDependencies,
): () => void {
    const handleClick = (event: MouseEvent): void => {
        if (!(event.target instanceof Element)) return;

        const toggle = event.target.closest<HTMLElement>(".group-toggle");
        if (toggle) {
            event.preventDefault();
            const list = toggle.nextElementSibling;
            if (list?.classList.contains("group-list")) {
                list.classList.toggle("collapsed-group");
                toggle.classList.toggle("open");
            }
            return;
        }

        const navItem = event.target.closest<HTMLElement>(".nav-item[data-route]");
        if (navItem?.dataset.route) {
            event.preventDefault();
            event.stopPropagation();
            deps.router.navigate(navItem.dataset.route);
            return;
        }

        const row = event.target.closest<HTMLTableRowElement>("table.scoring-table tr");
        if (!row || !row.closest(".details-scoring-wrapper.is-multi-wave")) return;

        const { seasonId, siteId } = deps.mapState.getView();
        if (!seasonId || !siteId) return;

        const siteUrl = `#/${seasonId}/${toSiteNavId(seasonId, siteId)}`;
        if (row.closest("thead, tfoot")) {
            event.preventDefault();
            event.stopPropagation();
            deps.router.navigate(siteUrl);
            return;
        }

        const wave = row.querySelector<HTMLElement>('td[data-tooltip-type="wave"][data-wave]')?.dataset.wave;
        if (wave) {
            event.preventDefault();
            event.stopPropagation();
            deps.router.navigate(`${siteUrl}/wave-${wave}`);
        }
    };

    const handleMouseOver = (event: MouseEvent): void => {
        if (!(event.target instanceof Element)) return;
        const navItem = event.target.closest<HTMLElement>(".nav-item[data-site-id]");
        if (navItem?.dataset.siteId && !navItem.hasAttribute("disabled")) {
            deps.mapState.setHoveredSite(navItem.dataset.siteId);
        }
    };

    const handleMouseOut = (event: MouseEvent): void => {
        if (!(event.target instanceof Element)) return;
        const navItem = event.target.closest<HTMLElement>(".nav-item[data-site-id]");
        if (!navItem || (event.relatedTarget instanceof Node && navItem.contains(event.relatedTarget))) return;
        if (deps.mapState.getHoveredSite() === navItem.dataset.siteId) {
            deps.mapState.setHoveredSite(undefined);
        }
    };

    const handleChange = (event: Event): void => {
        if (event.target instanceof Element && event.target.id === `${CUSTOM_SEASON_ID}-file-input`) {
            event.preventDefault();
            event.stopPropagation();
            void deps.onCustomFileChange?.(event);
        }
    };

    container.addEventListener("click", handleClick);
    container.addEventListener("change", handleChange);
    container.addEventListener("mouseover", handleMouseOver);
    container.addEventListener("mouseout", handleMouseOut);

    return () => {
        container.removeEventListener("click", handleClick);
        container.removeEventListener("change", handleChange);
        container.removeEventListener("mouseover", handleMouseOver);
        container.removeEventListener("mouseout", handleMouseOut);
        deps.mapState.setHoveredSite(undefined);
    };
}
