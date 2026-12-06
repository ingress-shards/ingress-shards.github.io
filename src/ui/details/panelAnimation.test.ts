import { afterEach, describe, expect, it, vi } from "vitest";
import { animatePanelCollapse } from "./panelAnimation.js";

interface MockAnimation {
    onfinish: (() => void) | null;
    cancel: ReturnType<typeof vi.fn>;
}

interface AnimateCall {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    animation: MockAnimation;
}

interface MockElementHarness {
    element: HTMLElement;
    classes: Set<string>;
    animateCalls: AnimateCall[];
}

function createMockClassList(classes: Set<string>): DOMTokenList {
    return {
        add: (...tokens: string[]) => {
            tokens.forEach((token) => classes.add(token));
        },
        remove: (...tokens: string[]) => {
            tokens.forEach((token) => classes.delete(token));
        },
        toggle: (token: string, force?: boolean) => {
            if (force === undefined) {
                if (classes.has(token)) {
                    classes.delete(token);
                    return false;
                }
                classes.add(token);
                return true;
            }
            if (force) {
                classes.add(token);
            } else {
                classes.delete(token);
            }
            return force;
        },
        contains: (token: string) => classes.has(token),
    } as unknown as DOMTokenList;
}

function createMockElement(options?: {
    initiallyCollapsed?: boolean;
    supportsAnimate?: boolean;
    expandedRect?: { width: number; height: number };
    collapsedRect?: { width: number; height: number };
    inFlightRect?: { width: number; height: number };
}): MockElementHarness {
    const classes = new Set<string>(options?.initiallyCollapsed ? ["collapsed"] : []);
    const expandedRect = options?.expandedRect ?? { width: 300, height: 200 };
    const collapsedRect = options?.collapsedRect ?? { width: 140, height: 40 };
    const animateCalls: AnimateCall[] = [];

    const baseElement = {
        classList: createMockClassList(classes),
        getBoundingClientRect: () => {
            if (options?.inFlightRect && classes.has("is-animating")) {
                return options.inFlightRect as DOMRect;
            }
            return (classes.has("collapsed") ? collapsedRect : expandedRect) as DOMRect;
        },
    };

    if (options?.supportsAnimate !== false) {
        (baseElement as { animate?: HTMLElement["animate"] }).animate = ((
            keyframes: Keyframe[],
            animOptions: KeyframeAnimationOptions,
        ) => {
            const animation: MockAnimation = { onfinish: null, cancel: vi.fn() };
            animateCalls.push({ keyframes, options: animOptions, animation });
            return animation as unknown as Animation;
        }) as unknown as HTMLElement["animate"];
    }

    return {
        element: baseElement as unknown as HTMLElement,
        classes,
        animateCalls,
    };
}

describe("animatePanelCollapse", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("falls back to toggling collapsed immediately when Web Animations API is unavailable", () => {
        const container = createMockElement({ supportsAnimate: false });
        const body = createMockElement();

        const handle = animatePanelCollapse(container.element, [body.element], true);

        expect(handle).toBeUndefined();
        expect(container.classes.has("collapsed")).toBe(true);
        expect(container.classes.has("is-animating")).toBe(false);
    });

    it("falls back immediately when prefers-reduced-motion: reduce is active", () => {
        vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
            matches: query === "(prefers-reduced-motion: reduce)",
        })));
        const container = createMockElement();
        const body = createMockElement();

        const handle = animatePanelCollapse(container.element, [body.element], true);

        expect(handle).toBeUndefined();
        expect(container.animateCalls).toHaveLength(0);
        expect(body.animateCalls).toHaveLength(0);
        expect(container.classes.has("collapsed")).toBe(true);
        expect(container.classes.has("is-animating")).toBe(false);
    });

    it("returns undefined without animating when collapsed and expanded rects match", () => {
        const container = createMockElement({
            expandedRect: { width: 200, height: 100 },
            collapsedRect: { width: 200, height: 100 },
        });
        const body = createMockElement();

        const handle = animatePanelCollapse(container.element, [body.element], true);

        expect(handle).toBeUndefined();
        expect(container.animateCalls).toHaveLength(0);
        expect(container.classes.has("collapsed")).toBe(true);
    });

    it("animates container dimensions and body opacity on collapse, applying collapsed class on finish", () => {
        const container = createMockElement({ initiallyCollapsed: false });
        const body = createMockElement();
        const onFinish = vi.fn();

        const handle = animatePanelCollapse(container.element, [body.element], true, undefined, onFinish);

        expect(handle?.isActive).toBe(true);
        expect(container.classes.has("collapsed")).toBe(false);
        expect(container.classes.has("is-animating")).toBe(true);
        expect(container.animateCalls).toHaveLength(1);
        expect(container.animateCalls[0]?.keyframes).toEqual([
            { width: "300px", height: "200px" },
            { width: "140px", height: "40px" },
        ]);
        expect(body.animateCalls[0]?.keyframes).toEqual([
            { opacity: 1 },
            { opacity: 0 },
        ]);

        container.animateCalls[0]?.animation.onfinish?.();

        expect(handle?.isActive).toBe(false);
        expect(container.classes.has("collapsed")).toBe(true);
        expect(container.classes.has("is-animating")).toBe(false);
        expect(container.animateCalls[0]?.animation.cancel).toHaveBeenCalledTimes(1);
        expect(body.animateCalls[0]?.animation.cancel).toHaveBeenCalledTimes(1);
        expect(onFinish).toHaveBeenCalledTimes(1);
    });

    it("animates container dimensions and body opacity on expand without re-adding collapsed on finish", () => {
        const container = createMockElement({ initiallyCollapsed: true });
        const body = createMockElement();

        const handle = animatePanelCollapse(container.element, [body.element], false);

        expect(container.classes.has("collapsed")).toBe(false);
        expect(container.classes.has("is-animating")).toBe(true);
        expect(container.animateCalls[0]?.keyframes).toEqual([
            { width: "140px", height: "40px" },
            { width: "300px", height: "200px" },
        ]);
        expect(body.animateCalls[0]?.keyframes).toEqual([
            { opacity: 0 },
            { opacity: 1 },
        ]);

        container.animateCalls[0]?.animation.onfinish?.();

        expect(handle?.isActive).toBe(false);
        expect(container.classes.has("collapsed")).toBe(false);
        expect(container.classes.has("is-animating")).toBe(false);
    });

    it("captures live computed body opacity before cancelling an in-flight animation on reversal", () => {
        vi.stubGlobal("getComputedStyle", vi.fn(() => ({ opacity: "0.45" })));
        const container = createMockElement({
            initiallyCollapsed: false,
            inFlightRect: { width: 220, height: 120 },
        });
        const body = createMockElement();

        const firstHandle = animatePanelCollapse(container.element, [body.element], true);
        expect(firstHandle?.isActive).toBe(true);

        const secondHandle = animatePanelCollapse(container.element, [body.element], false, firstHandle);

        expect(firstHandle?.isActive).toBe(false);
        expect(container.animateCalls[0]?.animation.cancel).toHaveBeenCalledTimes(1);
        expect(container.animateCalls[0]?.animation.onfinish).toBeNull();
        expect(secondHandle?.isActive).toBe(true);
        expect(container.animateCalls[1]?.keyframes).toEqual([
            { width: "220px", height: "120px" },
            { width: "300px", height: "200px" },
        ]);
        expect(body.animateCalls[1]?.keyframes).toEqual([
            { opacity: 0.45 },
            { opacity: 1 },
        ]);
    });

    it("cancels container and body animations via handle.cancel() and ignores subsequent onfinish calls", () => {
        const container = createMockElement({ initiallyCollapsed: false });
        const body = createMockElement();
        const onFinish = vi.fn();

        const handle = animatePanelCollapse(container.element, [body.element], true, undefined, onFinish);
        const containerAnim = container.animateCalls[0]?.animation;
        const bodyAnim = body.animateCalls[0]?.animation;

        handle?.cancel();
        containerAnim?.onfinish?.();

        expect(handle?.isActive).toBe(false);
        expect(container.classes.has("is-animating")).toBe(false);
        expect(containerAnim?.cancel).toHaveBeenCalledTimes(1);
        expect(bodyAnim?.cancel).toHaveBeenCalledTimes(1);
        expect(onFinish).not.toHaveBeenCalled();
    });
});
