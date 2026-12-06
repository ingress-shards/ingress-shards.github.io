import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_SEASON_ID } from "../../data/SeasonDataStore.js";
import type { ViewState } from "../../state/MapState.js";
import { bindDetailsPanelInteractions } from "./detailsInteractions.js";

class MockNode {
    public parentElement: MockElement | null = null;

    public contains(other: unknown): boolean {
        let current: unknown = other;
        while (current instanceof MockNode) {
            if (current === this) return true;
            current = current.parentElement;
        }
        return false;
    }
}

class MockElement extends MockNode {
    public id = "";
    public nextElementSibling: MockElement | null = null;
    public dataset: Record<string, string> = {};
    public readonly classList: DOMTokenList;
    private readonly classes = new Set<string>();
    private readonly attrs = new Set<string>();
    private readonly listeners = new Map<string, Set<(event: unknown) => void>>();
    private readonly closestMatches = new Map<string, MockElement | null>();
    private readonly queryMatches = new Map<string, MockElement | null>();

    constructor(initialClasses: string[] = []) {
        super();
        initialClasses.forEach((cls) => this.classes.add(cls));
        this.classList = {
            add: (...tokens: string[]) => tokens.forEach((token) => this.classes.add(token)),
            remove: (...tokens: string[]) => tokens.forEach((token) => this.classes.delete(token)),
            toggle: (token: string) => {
                if (this.classes.has(token)) {
                    this.classes.delete(token);
                    return false;
                }
                this.classes.add(token);
                return true;
            },
            contains: (token: string) => this.classes.has(token),
        } as unknown as DOMTokenList;
    }

    public setClosest(selector: string, element: MockElement | null): void {
        this.closestMatches.set(selector, element);
    }

    public setQuerySelector(selector: string, element: MockElement | null): void {
        this.queryMatches.set(selector, element);
    }

    public setAttribute(name: string): void {
        this.attrs.add(name);
    }

    public hasAttribute(name: string): boolean {
        return this.attrs.has(name);
    }

    public closest<T extends Element = Element>(selector: string): T | null {
        return (this.closestMatches.get(selector) ?? null) as T | null;
    }

    public querySelector<T extends Element = Element>(selector: string): T | null {
        return (this.queryMatches.get(selector) ?? null) as T | null;
    }

    public addEventListener(type: string, handler: (event: unknown) => void): void {
        const set = this.listeners.get(type) ?? new Set();
        set.add(handler);
        this.listeners.set(type, set);
    }

    public removeEventListener(type: string, handler: (event: unknown) => void): void {
        this.listeners.get(type)?.delete(handler);
    }

    public dispatch(type: string, event: {
        target: MockElement;
        relatedTarget?: MockNode | null;
        preventDefault: ReturnType<typeof vi.fn>;
        stopPropagation: ReturnType<typeof vi.fn>;
    }): void {
        for (const handler of this.listeners.get(type) ?? []) {
            handler(event);
        }
    }
}

function createEvent(target: MockElement, relatedTarget: MockNode | null = null) {
    return {
        target,
        relatedTarget,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
    };
}

describe("bindDetailsPanelInteractions", () => {
    let container: MockElement;
    let hoveredSite: string | undefined;
    let currentView: ViewState;
    let navigate: ReturnType<typeof vi.fn<(url: string) => void>>;
    let setHoveredSite: ReturnType<typeof vi.fn<(siteId: string | undefined) => void>>;
    let onCustomFileChange: ReturnType<typeof vi.fn<(event: Event) => void>>;

    beforeEach(() => {
        vi.stubGlobal("Node", MockNode);
        vi.stubGlobal("Element", MockElement);

        container = new MockElement();
        hoveredSite = undefined;
        currentView = { seasonId: "2026-apollo", siteId: "2026-apollo-helsinki" };
        navigate = vi.fn<(url: string) => void>();
        setHoveredSite = vi.fn<(siteId: string | undefined) => void>((siteId) => {
            hoveredSite = siteId;
        });
        onCustomFileChange = vi.fn<(event: Event) => void>();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function bind(includeCustomCallback = true) {
        return bindDetailsPanelInteractions(container as unknown as HTMLElement, {
            mapState: {
                getView: () => currentView,
                getHoveredSite: () => hoveredSite,
                setHoveredSite,
            },
            router: { navigate },
            ...(includeCustomCallback ? { onCustomFileChange } : {}),
        });
    }

    it("toggles collapsed-group on sibling group-list when clicking a group-toggle", () => {
        const list = new MockElement(["group-list", "collapsed-group"]);
        const toggle = new MockElement(["group-toggle"]);
        toggle.nextElementSibling = list;
        const icon = new MockElement();
        icon.setClosest(".group-toggle", toggle);

        bind();
        const event = createEvent(icon);
        container.dispatch("click", event);

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(list.classList.contains("collapsed-group")).toBe(false);
        expect(toggle.classList.contains("open")).toBe(true);
    });

    it("navigates to data-route when clicking a nav-item", () => {
        const navItem = new MockElement(["nav-item"]);
        navItem.dataset.route = "#/2026-apollo/helsinki";
        const cell = new MockElement();
        cell.setClosest(".nav-item[data-route]", navItem);

        bind();
        const event = createEvent(cell);
        container.dispatch("click", event);

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(event.stopPropagation).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith("#/2026-apollo/helsinki");
    });

    it("handles multi-wave scoring-table header, footer, and wave row clicks and ignores single-wave tables", () => {
        const multiWaveWrapper = new MockElement(["details-scoring-wrapper", "is-multi-wave"]);
        const headerRow = new MockElement();
        headerRow.setClosest(".details-scoring-wrapper.is-multi-wave", multiWaveWrapper);
        headerRow.setClosest("thead, tfoot", new MockElement());

        const waveCell = new MockElement();
        waveCell.dataset.wave = "2";
        const waveRow = new MockElement();
        waveRow.setClosest(".details-scoring-wrapper.is-multi-wave", multiWaveWrapper);
        waveRow.setQuerySelector('td[data-tooltip-type="wave"][data-wave]', waveCell);

        const singleWaveRow = new MockElement();

        const targetHeader = new MockElement();
        targetHeader.setClosest("table.scoring-table tr", headerRow);
        const targetWave = new MockElement();
        targetWave.setClosest("table.scoring-table tr", waveRow);
        const targetSingle = new MockElement();
        targetSingle.setClosest("table.scoring-table tr", singleWaveRow);

        bind();
        container.dispatch("click", createEvent(targetHeader));
        expect(navigate).toHaveBeenNthCalledWith(1, "#/2026-apollo/helsinki");

        container.dispatch("click", createEvent(targetWave));
        expect(navigate).toHaveBeenNthCalledWith(2, "#/2026-apollo/helsinki/wave-2");

        container.dispatch("click", createEvent(targetSingle));
        expect(navigate).toHaveBeenCalledTimes(2);
    });

    it("tracks hovered site on mouseover/mouseout while ignoring disabled items and child transitions", () => {
        const navItem = new MockElement(["nav-item"]);
        navItem.dataset.siteId = "2026-apollo-helsinki";
        const child = new MockElement();
        child.parentElement = navItem;
        child.setClosest(".nav-item[data-site-id]", navItem);
        navItem.setClosest(".nav-item[data-site-id]", navItem);

        const disabledNav = new MockElement(["nav-item"]);
        disabledNav.dataset.siteId = "2026-apollo-oslo";
        disabledNav.setAttribute("disabled");
        disabledNav.setClosest(".nav-item[data-site-id]", disabledNav);

        bind();

        container.dispatch("mouseover", createEvent(disabledNav));
        expect(setHoveredSite).not.toHaveBeenCalled();

        container.dispatch("mouseover", createEvent(navItem));
        expect(setHoveredSite).toHaveBeenLastCalledWith("2026-apollo-helsinki");

        // Moving pointer into child element should not clear hovered site
        container.dispatch("mouseout", createEvent(navItem, child));
        expect(hoveredSite).toBe("2026-apollo-helsinki");

        // Moving pointer outside navItem clears hovered site
        container.dispatch("mouseout", createEvent(navItem, new MockElement()));
        expect(setHoveredSite).toHaveBeenLastCalledWith(undefined);
        expect(hoveredSite).toBeUndefined();
    });

    it("forwards custom file input change events to onCustomFileChange", () => {
        const input = new MockElement();
        input.id = `${CUSTOM_SEASON_ID}-file-input`;

        bind();
        const event = createEvent(input);
        container.dispatch("change", event);

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(event.stopPropagation).toHaveBeenCalledTimes(1);
        expect(onCustomFileChange).toHaveBeenCalledWith(event);
    });

    it("detaches all listeners and clears hovered site on unbind", () => {
        const navItem = new MockElement(["nav-item"]);
        navItem.dataset.siteId = "2026-apollo-helsinki";
        navItem.dataset.route = "#/2026-apollo/helsinki";
        navItem.setClosest(".nav-item[data-site-id]", navItem);
        navItem.setClosest(".nav-item[data-route]", navItem);

        const unbind = bind();
        container.dispatch("mouseover", createEvent(navItem));
        expect(hoveredSite).toBe("2026-apollo-helsinki");

        unbind();
        expect(hoveredSite).toBeUndefined();

        container.dispatch("click", createEvent(navItem));
        container.dispatch("mouseover", createEvent(navItem));
        expect(navigate).not.toHaveBeenCalled();
        expect(setHoveredSite).toHaveBeenCalledTimes(2);
    });
});
