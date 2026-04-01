import { computed, ref } from 'vue';
import type { LinkButton, MusicButton, Profile } from '../types';
import {
  generateId,
  loadActiveProfileId,
  loadProfiles,
  saveActiveProfileId,
  saveProfiles,
} from './useStore';

export function useProfiles() {
  const profiles = ref<Profile[]>([]);
  const activeProfileId = ref<string | null>(null);

  const activeProfile = computed<Profile | null>(() =>
    profiles.value.find((p) => p.id === activeProfileId.value) ?? null,
  );

  const buttons = computed(() => activeProfile.value?.buttons ?? []);
  const musicButtons = computed(() => activeProfile.value?.musicButtons ?? []);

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

  async function createProfile(name: string): Promise<Profile> {
    const newProfile: Profile = { id: generateId(), name, buttons: [], musicButtons: [] };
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
    const [profs, activeId] = await Promise.all([loadProfiles(), loadActiveProfileId()]);

    if (profs.length === 0) {
      const defaultProfile: Profile = {
        id: generateId(),
        name: 'Default',
        buttons: [],
        musicButtons: [],
      };
      profs.push(defaultProfile);
      await saveProfiles(profs);
    }

    profiles.value = profs;
    activeProfileId.value =
      activeId && profs.some((p) => p.id === activeId) ? activeId : profs[0].id;
  }

  async function reset() {
    const defaultProfile: Profile = {
      id: generateId(),
      name: 'Default',
      buttons: [],
      musicButtons: [],
    };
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
    selectProfile,
    saveActiveButtons,
    saveActiveMusicButtons,
    createProfile,
    renameProfile,
    deleteProfile,
    init,
    reset,
  };
}
