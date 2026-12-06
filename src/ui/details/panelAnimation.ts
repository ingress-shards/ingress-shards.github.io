const ANIMATION_DURATION_MS = 250;
const ANIMATION_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

/** Handle for tracking and cancelling an in-flight panel collapse/expand animation. */
export interface PanelCollapseAnimation {
    readonly isActive: boolean;
    cancel(): void;
}

/**
 * Animates a panel container simultaneously across width and height between its collapsed
 * and expanded bounding boxes using the Web Animations API, avoiding inline style mutations.
 */
export function animatePanelCollapse(
    container: HTMLElement,
    bodyElements: readonly HTMLElement[],
    collapsed: boolean,
    previousAnimation?: PanelCollapseAnimation,
    onFinish?: () => void,
): PanelCollapseAnimation | undefined {
    const wasAnimating = Boolean(previousAnimation?.isActive);
    const fromRect = container.getBoundingClientRect();
    const bodyStartOpacities = bodyElements.map((element) => {
        if (!wasAnimating) return collapsed ? 1 : 0;
        const parsed = Number(getComputedStyle(element).opacity);
        return Number.isFinite(parsed) ? parsed : (collapsed ? 1 : 0);
    });

    previousAnimation?.cancel();

    const prefersReducedMotion = typeof globalThis.matchMedia === "function"
        && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof container.animate !== "function" || prefersReducedMotion) {
        container.classList.toggle("collapsed", collapsed);
        return undefined;
    }

    container.classList.toggle("collapsed", collapsed);
    const toRect = container.getBoundingClientRect();
    if (fromRect.width === toRect.width && fromRect.height === toRect.height) {
        return undefined;
    }

    if (collapsed) container.classList.remove("collapsed");
    container.classList.add("is-animating");

    const timing: KeyframeAnimationOptions = {
        duration: ANIMATION_DURATION_MS,
        easing: ANIMATION_EASING,
        fill: "forwards",
    };

    const containerAnimation = container.animate(
        [
            { width: `${fromRect.width}px`, height: `${fromRect.height}px` },
            { width: `${toRect.width}px`, height: `${toRect.height}px` },
        ],
        timing,
    );

    const bodyAnimations = bodyElements.map((element, index) => element.animate(
        [
            { opacity: bodyStartOpacities[index] },
            { opacity: collapsed ? 0 : 1 },
        ],
        timing,
    ));

    let active = true;
    const clearAnimations = (): void => {
        containerAnimation.onfinish = null;
        containerAnimation.cancel();
        bodyAnimations.forEach((animation) => animation.cancel());
    };

    containerAnimation.onfinish = () => {
        if (!active) return;
        active = false;
        if (collapsed) container.classList.add("collapsed");
        container.classList.remove("is-animating");
        clearAnimations();
        onFinish?.();
    };

    return {
        get isActive(): boolean {
            return active;
        },
        cancel(): void {
            if (!active) return;
            active = false;
            clearAnimations();
            container.classList.remove("is-animating");
        },
    };
}
