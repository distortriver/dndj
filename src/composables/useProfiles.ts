import { computed, ref } from 'vue';
import type { LinkButton, MusicButton, Profile, SceneGroup } from '../types';
import {
  generateId,
  loadActiveProfileId,
  loadProfiles,
  saveActiveProfileId,
  saveProfiles,
} from './useStore';

/** Recursively ensure every group node has children:[] and no legacy sentinel id. */
function migrateGroup(g: SceneGroup): SceneGroup {
  const id = g.id === '__ungrouped__' ? generateId() : g.id;
  const name = g.id === '__ungrouped__' ? 'Ungrouped' : g.name;
  const children = Array.isArray(g.children) ? g.children.map(migrateGroup) : [];
  return { ...g, id, name, children };
}

/** Migrate a profile that was saved before sceneGroups / children existed. */
function migrateProfile(p: Profile): Profile {
  if (p.sceneGroups && p.sceneGroups.length > 0) {
    return { ...p, sceneGroups: p.sceneGroups.map(migrateGroup) };
  }
  // Profile predates sceneGroups entirely — wrap all buttons in a real group
  const migrated: SceneGroup = {
    id: generateId(),
    name: 'Ungrouped',
    collapsed: false,
    buttonIds: p.buttons.map((b) => b.id),
    children: [],
  };
  return { ...p, sceneGroups: [migrated] };
}

function makeDefaultProfile(name = 'Default'): Profile {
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

  const activeProfile = computed<Profile | null>(() =>
    profiles.value.find((p) => p.id === activeProfileId.value) ?? null,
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
      await selectProfile(profiles.value[0]?.id ?? '');
    }
  }

  async function init() {
    const [rawProfs, activeId] = await Promise.all([loadProfiles(), loadActiveProfileId()]);

    let profs = rawProfs.map(migrateProfile);

    if (profs.length === 0) {
      const defaultProfile = makeDefaultProfile();
      profs.push(defaultProfile);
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
