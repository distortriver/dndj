import { onMounted, onUnmounted, ref } from "vue";
import { availableMonitors } from "@tauri-apps/api/window";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { Monitor } from "../types";

export function useMonitors() {
    const monitors = ref<Monitor[]>([]);
    const viewerWindows = new Map<number, WebviewWindow>();

    async function refresh() {
        monitors.value = (await availableMonitors()) as Monitor[];
    }

    function monitorKey(ms: Monitor[]): string {
        return ms
            .map(
                (m) => `${m.name}:${m.position.x},${m.position.y}:${m.size.width}x${m.size.height}`
            )
            .sort()
            .join("|");
    }

    async function handleChange(next: Monitor[]) {
        const prev = monitors.value;
        monitors.value = next;
        for (const [idx, win] of viewerWindows) {
            const prevMon = prev[idx];
            const nextMon = next[idx];
            const gone =
                !nextMon ||
                (prevMon &&
                    (prevMon.position.x !== nextMon.position.x ||
                        prevMon.position.y !== nextMon.position.y));
            if (gone) {
                try {
                    await win.close();
                } catch {
                    /* already closed */
                }
                viewerWindows.delete(idx);
            }
        }
    }

    let pollId: ReturnType<typeof setInterval> | null = null;

    function startPolling() {
        let lastKey = monitorKey(monitors.value);
        pollId = setInterval(async () => {
            const next = (await availableMonitors()) as Monitor[];
            const key = monitorKey(next);
            if (key !== lastKey) {
                lastKey = key;
                await handleChange(next);
            }
        }, 2000);
    }

    function stopPolling() {
        if (pollId !== null) {
            clearInterval(pollId);
            pollId = null;
        }
    }

    onMounted(async () => {
        monitors.value = (await availableMonitors()) as Monitor[];
        startPolling();
    });

    onUnmounted(stopPolling);

    return { monitors, viewerWindows, refresh };
}
