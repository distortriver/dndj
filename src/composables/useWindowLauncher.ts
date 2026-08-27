import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { LinkButton, Monitor } from "../types";

export function useWindowLauncher(
    monitors: { value: Monitor[] },
    viewerWindows: Map<number, WebviewWindow>
) {
    /** Id of the scene currently shown in each viewer window, keyed by monitor index. */
    const activeScenes = ref<Record<number, string>>({});

    function viewerLabel(monitorIndex: number): string {
        return `viewer-${monitorIndex}`;
    }

    function buildViewerUrl(btn: LinkButton): string {
        if (btn.imageMode && btn.imagePath) {
            const encoded = btoa(unescape(encodeURIComponent(btn.imagePath)));
            const rotation = btn.imageRotation ?? 0;
            return `${window.location.origin}/image-viewer.html?src=${encoded}&rot=${rotation}`;
        }
        return btn.url;
    }

    async function launchButton(btn: LinkButton): Promise<void> {
        // Fall back to monitor 0 (primary) if the requested display isn't available
        const effectiveIndex = monitors.value[btn.monitorIndex] ? btn.monitorIndex : 0;
        const monitor = monitors.value[effectiveIndex] ?? null;
        const label = viewerLabel(effectiveIndex);
        const existing = viewerWindows.get(effectiveIndex);
        const viewerUrl = buildViewerUrl(btn);

        if (existing) {
            try {
                await invoke("navigate_webview", { label, url: viewerUrl });
                await existing.setFullscreen(btn.fullscreen);
                await existing.setFocus();
                activeScenes.value[effectiveIndex] = btn.id;
            } catch (e) {
                console.error("navigate failed, recreating window:", e);
                viewerWindows.delete(effectiveIndex);
                delete activeScenes.value[effectiveIndex];
                return launchButton(btn);
            }
            return;
        }

        const x = monitor ? monitor.position.x / monitor.scaleFactor : 0;
        const y = monitor ? monitor.position.y / monitor.scaleFactor : 0;
        const width = monitor ? monitor.size.width / monitor.scaleFactor : 800;
        const height = monitor ? monitor.size.height / monitor.scaleFactor : 600;

        const win = new WebviewWindow(label, {
            url: viewerUrl,
            x,
            y,
            width,
            height,
            fullscreen: btn.fullscreen,
            title: "DnDj window",
        });
        viewerWindows.set(effectiveIndex, win);
        activeScenes.value[effectiveIndex] = btn.id;
        win.once("tauri://created", () => console.log(`viewer ${label} created`));
        win.once("tauri://error", (e) => {
            console.error(`viewer ${label} error:`, e);
            win.close();
            viewerWindows.delete(effectiveIndex);
            delete activeScenes.value[effectiveIndex];
        });
        win.once("tauri://destroyed", () => {
            viewerWindows.delete(effectiveIndex);
            delete activeScenes.value[effectiveIndex];
        });
    }

    /** Emit a rotate event to all currently open viewer windows. */
    async function rotateViewers(): Promise<void> {
        for (const win of viewerWindows.values()) {
            try {
                await win.emit("viewer-rotate", {});
            } catch (e) {
                console.error("Failed to emit rotate to viewer:", e);
            }
        }
    }

    return { launchButton, rotateViewers, activeScenes };
}
