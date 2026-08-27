import { computed, ref } from "vue";
import type { LinkButton, MusicButton, Profile, SceneGroup } from "../types";
import {
    generateId,
    loadActiveProfileId,
    loadProfiles,
    saveActiveProfileId,
    saveProfiles,
} from "./useStore";

/** Recursively ensure every group node has children:[] and no legacy sentinel id. */
function migrateGroup(g: SceneGroup): SceneGroup {
    const id = g.id === "__ungrouped__" ? generateId() : g.id;
    const name = g.id === "__ungrouped__" ? "Ungrouped" : g.name;
    const children = Array.isArray(g.children) ? g.children.map(migrateGroup) : [];
    const buttonIds = Array.isArray(g.buttonIds) ? g.buttonIds : [];
    const order = Array.isArray(g.order) ? g.order : undefined;
    return { ...g, id, name, buttonIds, children, order };
}

/** Collect every button id referenced anywhere in a group tree. */
function collectReferencedIds(groups: SceneGroup[], out: Set<string> = new Set()): Set<string> {
    for (const g of groups) {
        for (const id of g.buttonIds) out.add(id);
        collectReferencedIds(g.children, out);
    }
    return out;
}

/**
 * Normalize a stored profile: fill in `sceneGroups` / `children` for profiles saved
 * before the tree existed, and re-attach any button that no group references
 * (otherwise it would be invisible and impossible to delete from the UI).
 * Returns `changed` so the caller can persist the result once instead of
 * re-running the migration on every launch.
 */
function migrateProfile(p: Profile): { profile: Profile; changed: boolean } {
    const hadGroups = Array.isArray(p.sceneGroups);
    const buttons = Array.isArray(p.buttons) ? p.buttons : [];
    const groups = hadGroups ? p.sceneGroups.map(migrateGroup) : [];

    const referenced = collectReferencedIds(groups);
    const orphanIds = buttons.filter((b) => !referenced.has(b.id)).map((b) => b.id);

    // Only synthesize a group when there is actually something to hold — an empty
    // profile must stay empty so the "no scenes yet" state still shows.
    if (orphanIds.length > 0) {
        groups.push({
            id: generateId(),
            name: "Ungrouped",
            collapsed: false,
            buttonIds: orphanIds,
            children: [],
        });
    }

    const changed = !hadGroups || JSON.stringify(p.sceneGroups) !== JSON.stringify(groups);
    return { profile: { ...p, buttons, sceneGroups: groups }, changed };
}

function makeDefaultProfile(name = "Default"): Profile {
    return {
        id: generateId(),
        name,
        buttons: [],
        musicButtons: [],
        sceneGroups: [],
    };
}

export function useProfiles() {
    const profiles = ref<Profile[]>([]);
    const activeProfileId = ref<string | null>(null);

    const activeProfile = computed<Profile | null>(
        () => profiles.value.find((p) => p.id === activeProfileId.value) ?? null
    );

    const buttons = computed(() => activeProfile.value?.buttons ?? []);
    const musicButtons = computed(() => activeProfile.value?.musicButtons ?? []);
    const sceneGroups = computed(() => activeProfile.value?.sceneGroups ?? []);

    async function selectProfile(id: string) {
        activeProfileId.value = id;
        await saveActiveProfileId(id);
    }

    async function saveActiveButtons(btns: LinkButton[]) {
        if (!activeProfile.value) return;
        const idx = profiles.value.findIndex((p) => p.id === activeProfileId.value);
        if (idx === -1) return;
        profiles.value[idx] = { ...profiles.value[idx], buttons: btns };
        await saveProfiles(profiles.value);
    }

    async function saveActiveMusicButtons(btns: MusicButton[]) {
        if (!activeProfile.value) return;
        const idx = profiles.value.findIndex((p) => p.id === activeProfileId.value);
        if (idx === -1) return;
        profiles.value[idx] = { ...profiles.value[idx], musicButtons: btns };
        await saveProfiles(profiles.value);
    }

    async function saveActiveSceneGroups(groups: SceneGroup[]) {
        if (!activeProfile.value) return;
        const idx = profiles.value.findIndex((p) => p.id === activeProfileId.value);
        if (idx === -1) return;
        profiles.value[idx] = { ...profiles.value[idx], sceneGroups: groups };
        await saveProfiles(profiles.value);
    }

    async function createProfile(name: string): Promise<Profile> {
        const newProfile: Profile = makeDefaultProfile(name);
        newProfile.id = generateId();
        profiles.value.push(newProfile);
        await saveProfiles(profiles.value);
        await selectProfile(newProfile.id);
        return newProfile;
    }

    async function renameProfile(id: string, name: string) {
        const idx = profiles.value.findIndex((p) => p.id === id);
        if (idx !== -1) {
            profiles.value[idx] = { ...profiles.value[idx], name };
            await saveProfiles(profiles.value);
        }
    }

    async function deleteProfile(id: string) {
        profiles.value = profiles.value.filter((p) => p.id !== id);
        await saveProfiles(profiles.value);
        if (activeProfileId.value === id) {
            await selectProfile(profiles.value[0]?.id ?? "");
        }
    }

    async function init() {
        const [rawProfs, activeId] = await Promise.all([loadProfiles(), loadActiveProfileId()]);

        const migrated = rawProfs.map(migrateProfile);
        const profs = migrated.map((m) => m.profile);

        if (profs.length === 0) {
            profs.push(makeDefaultProfile());
            await saveProfiles(profs);
        } else if (migrated.some((m) => m.changed)) {
            // Persist the migration once so it does not re-run (and re-generate group
            // ids) on every launch.
            await saveProfiles(profs);
        }

        profiles.value = profs;
        activeProfileId.value =
            activeId && profs.some((p) => p.id === activeId) ? activeId : profs[0].id;
    }

    async function reset() {
        const defaultProfile = makeDefaultProfile();
        profiles.value = [defaultProfile];
        await saveProfiles(profiles.value);
        await selectProfile(defaultProfile.id);
    }

    return {
        profiles,
        activeProfileId,
        activeProfile,
        buttons,
        musicButtons,
        sceneGroups,
        selectProfile,
        saveActiveButtons,
        saveActiveMusicButtons,
        saveActiveSceneGroups,
        createProfile,
        renameProfile,
        deleteProfile,
        init,
        reset,
    };
}
