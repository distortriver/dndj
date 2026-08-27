import { load } from "@tauri-apps/plugin-store";
import type { Profile } from "../types";

const STORE_FILE = "dndj.json";
const PROFILES_STORE_KEY = "profiles";
const ACTIVE_PROFILE_STORE_KEY = "activeProfileId";

export function generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export async function loadProfiles(): Promise<Profile[]> {
    try {
        const store = await load(STORE_FILE);
        const val = await store.get<Profile[]>(PROFILES_STORE_KEY);
        return val ?? [];
    } catch {
        return [];
    }
}

export async function saveProfiles(ps: Profile[]): Promise<void> {
    try {
        const store = await load(STORE_FILE);
        await store.set(PROFILES_STORE_KEY, ps);
        await store.save();
    } catch (e) {
        console.error("Failed to save profiles:", e);
    }
}

export async function loadActiveProfileId(): Promise<string | null> {
    try {
        const store = await load(STORE_FILE);
        return (await store.get<string>(ACTIVE_PROFILE_STORE_KEY)) ?? null;
    } catch {
        return null;
    }
}

export async function saveActiveProfileId(id: string | null): Promise<void> {
    try {
        const store = await load(STORE_FILE);
        await store.set(ACTIVE_PROFILE_STORE_KEY, id);
        await store.save();
    } catch (e) {
        console.error("Failed to save active profile id:", e);
    }
}

export async function clearStore(): Promise<void> {
    const store = await load(STORE_FILE);
    await store.clear();
    await store.save();
}
