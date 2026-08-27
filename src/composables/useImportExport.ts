import { invoke } from "@tauri-apps/api/core";
import { save as dialogSave, open as dialogOpen } from "@tauri-apps/plugin-dialog";
import type { LinkButton, MusicButton, SceneGroup } from "../types";
import { generateId } from "./useStore";

interface ExportData {
    buttons: LinkButton[];
    musicButtons: MusicButton[];
    sceneGroups?: SceneGroup[];
}

function buildExportFilename(profileName: string): string {
    const slug = profileName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return `${slug}-${date}.dndj`;
}

/**
 * Merge an imported group tree into the existing one, matching nodes by id.
 * Group metadata (name, collapsed) comes from the archive, but `buttonIds` are
 * unioned so scenes added locally since the export are not dropped.
 */
function mergeGroupTree(existing: SceneGroup[], incoming: SceneGroup[]): SceneGroup[] {
    const map = new Map(existing.map((g) => [g.id, g]));
    for (const g of incoming) {
        if (g.id && typeof g.name === "string") {
            const ex = map.get(g.id);
            const children = mergeGroupTree(ex?.children ?? [], g.children ?? []);
            const buttonIds = [...new Set([...(ex?.buttonIds ?? []), ...(g.buttonIds ?? [])])];
            // The archive decides the order of what it knows about; anything only the
            // local group has follows. groupItems() tolerates stale or partial lists.
            const order = [...new Set([...(g.order ?? []), ...(ex?.order ?? [])])];
            map.set(g.id, { ...g, buttonIds, children, order });
        }
    }
    return [...map.values()];
}

/** Collect every button id referenced anywhere in a group tree. */
function collectReferencedIds(groups: SceneGroup[], out: Set<string> = new Set()): Set<string> {
    for (const g of groups) {
        for (const id of g.buttonIds) out.add(id);
        collectReferencedIds(g.children ?? [], out);
    }
    return out;
}

export function useImportExport(
    buttons: { value: LinkButton[] },
    musicButtons: { value: MusicButton[] },
    sceneGroups: { value: SceneGroup[] },
    saveActiveButtons: (btns: LinkButton[]) => Promise<void>,
    saveActiveMusicButtons: (btns: MusicButton[]) => Promise<void>,
    saveActiveSceneGroups: (groups: SceneGroup[]) => Promise<void>,
    activeProfileName: { value: string }
) {
    async function exportProfile() {
        const path = await dialogSave({
            title: "Export profile",
            defaultPath: buildExportFilename(activeProfileName.value || "profile"),
            filters: [{ name: "DnDj archive", extensions: ["dndj"] }],
        });
        if (!path) return;
        const data: ExportData = {
            buttons: buttons.value,
            musicButtons: musicButtons.value,
            sceneGroups: sceneGroups.value,
        };
        try {
            await invoke("export_zip", { destPath: path, buttonsJson: JSON.stringify(data) });
        } catch (e) {
            console.error("Export failed:", e);
            alert("Export failed: " + e);
        }
    }

    async function importProfile() {
        const path = await dialogOpen({
            title: "Import into profile",
            multiple: false,
            filters: [{ name: "DnDj archive", extensions: ["dndj"] }],
        });
        if (!path) return;
        try {
            const result = await invoke<{
                buttons: LinkButton[];
                musicButtons: MusicButton[];
                sceneGroups?: SceneGroup[];
            }>("import_zip", { srcPath: path as string });

            const btnMap = new Map(buttons.value.map((b) => [b.id, b]));
            for (const b of result.buttons) {
                if (b.id && typeof b.label === "string") btnMap.set(b.id, b);
            }
            await saveActiveButtons([...btnMap.values()]);

            const musicMap = new Map(musicButtons.value.map((b) => [b.id, b]));
            for (const b of result.musicButtons) {
                if (b.id && typeof b.label === "string" && typeof b.youtubeUrl === "string") {
                    musicMap.set(b.id, b);
                }
            }
            await saveActiveMusicButtons([...musicMap.values()]);

            // Merge scene groups (recursively by id)
            const hasIncomingGroups = !!result.sceneGroups && result.sceneGroups.length > 0;
            const mergedGroups = hasIncomingGroups
                ? mergeGroupTree(sceneGroups.value, result.sceneGroups!)
                : [...sceneGroups.value];

            // Any imported button no group claims (archive predates groups, or its tree
            // simply does not reference it) goes into an "Imported" group — otherwise it
            // would exist in the profile but render nowhere.
            const referenced = collectReferencedIds(mergedGroups);
            const orphanIds = result.buttons
                .filter((b) => b.id && typeof b.label === "string" && !referenced.has(b.id))
                .map((b) => b.id);

            if (orphanIds.length > 0) {
                mergedGroups.push({
                    id: generateId(),
                    name: "Imported",
                    collapsed: false,
                    buttonIds: orphanIds,
                    children: [],
                });
            }

            if (hasIncomingGroups || orphanIds.length > 0) {
                await saveActiveSceneGroups(mergedGroups);
            }
        } catch (e) {
            console.error("Import failed:", e);
            alert("Import failed: " + e);
        }
    }

    return { exportProfile, importProfile };
}
