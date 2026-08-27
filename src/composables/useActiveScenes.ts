import { inject, provide, ref } from "vue";
import type { InjectionKey, Ref } from "vue";

/** Ids of the scenes currently displayed in a viewer window, keyed by monitor index. */
export type ActiveScenes = Ref<Record<number, string>>;

export type ActiveScenesContext = {
    activeScenes: ActiveScenes;
    /** Monitor index a scene is currently shown on, or null when it isn't on screen. */
    activeMonitorOf: (buttonId: string) => number | null;
};

export const activeScenesKey = Symbol("activeScenes") as InjectionKey<ActiveScenesContext>;

function makeContext(activeScenes: ActiveScenes): ActiveScenesContext {
    function activeMonitorOf(buttonId: string): number | null {
        for (const [idx, id] of Object.entries(activeScenes.value)) {
            if (id === buttonId) return Number(idx);
        }
        return null;
    }
    return { activeScenes, activeMonitorOf };
}

export function provideActiveScenes(activeScenes: ActiveScenes): ActiveScenesContext {
    const ctx = makeContext(activeScenes);
    provide(activeScenesKey, ctx);
    return ctx;
}

export function injectActiveScenes(): ActiveScenesContext {
    return inject(activeScenesKey) ?? makeContext(ref({}));
}
