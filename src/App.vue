<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { load } from '@tauri-apps/plugin-store';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';

import type { LinkButton, Monitor, MusicButton, Profile } from './types';
import ButtonCard from './components/ButtonCard.vue';
import ButtonFormModal from './components/ButtonFormModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import MusicCard from './components/MusicCard.vue';
import MusicFormModal from './components/MusicFormModal.vue';
import ProfileFormModal from './components/ProfileFormModal.vue';

// Monitors
const monitors = ref<Monitor[]>([]);

async function refreshMonitors() {
  monitors.value = (await availableMonitors()) as Monitor[];
}

// Persistent store
const STORE_FILE = 'dndj.json';
const PROFILES_STORE_KEY = 'profiles';
const ACTIVE_PROFILE_STORE_KEY = 'activeProfileId';

async function loadProfiles(): Promise<Profile[]> {
  try {
    const store = await load(STORE_FILE);
    const val = await store.get<Profile[]>(PROFILES_STORE_KEY);
    return val ?? [];
  } catch {
    return [];
  }
}

async function saveProfiles(ps: Profile[]) {
  try {
    const store = await load(STORE_FILE);
    await store.set(PROFILES_STORE_KEY, ps);
    await store.save();
  } catch (e) {
    console.error('Failed to save profiles:', e);
  }
}

async function loadActiveProfileId(): Promise<string | null> {
  try {
    const store = await load(STORE_FILE);
    return (await store.get<string>(ACTIVE_PROFILE_STORE_KEY)) ?? null;
  } catch {
    return null;
  }
}

async function saveActiveProfileId(id: string | null) {
  try {
    const store = await load(STORE_FILE);
    await store.set(ACTIVE_PROFILE_STORE_KEY, id);
    await store.save();
  } catch (e) {
    console.error('Failed to save active profile id:', e);
  }
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Profiles
const profiles = ref<Profile[]>([]);
const activeProfileId = ref<string | null>(null);
const profileDropdownOpen = ref(false);

const activeProfile = computed<Profile | null>(() =>
  profiles.value.find((p) => p.id === activeProfileId.value) ?? null,
);

/** Shorthand reactive refs into the active profile's arrays */
const buttons = computed(() => activeProfile.value?.buttons ?? []);
const musicButtons = computed(() => activeProfile.value?.musicButtons ?? []);

async function selectProfile(id: string | null) {
  activeProfileId.value = id;
  profileDropdownOpen.value = false;
  await saveActiveProfileId(id);
}

function toggleDropdown() {
  profileDropdownOpen.value = !profileDropdownOpen.value;
}

function closeDropdown() {
  profileDropdownOpen.value = false;
}

// Profile form modal
const profileFormVisible = ref(false);
const editingProfile = ref<Profile | null>(null);

function openCreateProfile() {
  editingProfile.value = null;
  profileFormVisible.value = true;
  profileDropdownOpen.value = false;
}

function openEditProfile(p: Profile) {
  editingProfile.value = p;
  profileFormVisible.value = true;
  profileDropdownOpen.value = false;
}

async function handleSaveProfile(name: string) {
  if (editingProfile.value) {
    const idx = profiles.value.findIndex((p) => p.id === editingProfile.value!.id);
    if (idx !== -1) {
      profiles.value[idx] = { ...profiles.value[idx], name };
    }
  } else {
    const newProfile: Profile = {
      id: generateId(),
      name,
      buttons: [],
      musicButtons: [],
    };
    profiles.value.push(newProfile);
    await saveProfiles(profiles.value);
    await selectProfile(newProfile.id);
    profileFormVisible.value = false;
    return;
  }
  await saveProfiles(profiles.value);
  profileFormVisible.value = false;
}

// Profile delete confirm
const profileConfirmVisible = ref(false);
const pendingDeleteProfileId = ref<string | null>(null);

function requestDeleteProfile(p: Profile) {
  pendingDeleteProfileId.value = p.id;
  profileConfirmVisible.value = true;
  profileDropdownOpen.value = false;
}

async function confirmDeleteProfile() {
  if (pendingDeleteProfileId.value) {
    profiles.value = profiles.value.filter((p) => p.id !== pendingDeleteProfileId.value);
    await saveProfiles(profiles.value);
    if (activeProfileId.value === pendingDeleteProfileId.value) {
      await selectProfile(profiles.value[0]?.id ?? null);
    }
  }
  profileConfirmVisible.value = false;
  pendingDeleteProfileId.value = null;
}

function cancelDeleteProfile() {
  profileConfirmVisible.value = false;
  pendingDeleteProfileId.value = null;
}

const pendingDeleteProfileLabel = () =>
  profiles.value.find((p) => p.id === pendingDeleteProfileId.value)?.name ?? '';

/** Mutate the active profile's button array and persist */
async function saveActiveButtons(btns: LinkButton[]) {
  if (!activeProfile.value) return;
  const idx = profiles.value.findIndex((p) => p.id === activeProfileId.value);
  if (idx === -1) return;
  profiles.value[idx] = { ...profiles.value[idx], buttons: btns };
  await saveProfiles(profiles.value);
}

/** Mutate the active profile's musicButton array and persist */
async function saveActiveMusicButtons(btns: MusicButton[]) {
  if (!activeProfile.value) return;
  const idx = profiles.value.findIndex((p) => p.id === activeProfileId.value);
  if (idx === -1) return;
  profiles.value[idx] = { ...profiles.value[idx], musicButtons: btns };
  await saveProfiles(profiles.value);
}

// Form modal (link buttons)
const formVisible = ref(false);
const editingButton = ref<LinkButton | null>(null);

function openCreate() {
  editingButton.value = null;
  formVisible.value = true;
}

function openEdit(btn: LinkButton) {
  editingButton.value = btn;
  formVisible.value = true;
}

async function handleSave(data: Omit<LinkButton, 'id'>) {
  const current = [...buttons.value];
  if (editingButton.value) {
    const prev = editingButton.value;
    if (prev.imageMode && prev.imagePath) {
      const imageChanged = data.imagePath !== prev.imagePath;
      const modeOff = !data.imageMode;
      if (imageChanged || modeOff) {
        invoke('delete_scene_image', { path: prev.imagePath }).catch(() => {});
      }
    }
    const idx = current.findIndex((b) => b.id === prev.id);
    if (idx !== -1) current[idx] = { ...data, id: prev.id };
  } else {
    current.push({ ...data, id: generateId() });
  }
  await saveActiveButtons(current);
  formVisible.value = false;
}

// Delete confirm dialog (link buttons
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: LinkButton) {
  pendingDeleteId.value = btn.id;
  confirmVisible.value = true;
}

async function confirmDelete() {
  if (pendingDeleteId.value) {
    const btn = buttons.value.find((b) => b.id === pendingDeleteId.value);
    if (btn?.imageMode && btn.imagePath) {
      invoke('delete_scene_image', { path: btn.imagePath }).catch(() => {});
    }
    await saveActiveButtons(buttons.value.filter((b) => b.id !== pendingDeleteId.value));
  }
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

function cancelDelete() {
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
  buttons.value.find((b) => b.id === pendingDeleteId.value)?.label ?? '';

// Music form modal
const musicFormVisible = ref(false);
const editingMusic = ref<MusicButton | null>(null);

function openCreateMusic() {
  editingMusic.value = null;
  musicFormVisible.value = true;
}

function openEditMusic(btn: MusicButton) {
  editingMusic.value = btn;
  musicFormVisible.value = true;
}

async function handleSaveMusic(data: Omit<MusicButton, 'id'>) {
  const current = [...musicButtons.value];
  if (editingMusic.value) {
    const idx = current.findIndex((b) => b.id === editingMusic.value!.id);
    if (idx !== -1) current[idx] = { ...data, id: editingMusic.value.id };
  } else {
    current.push({ ...data, id: generateId() });
  }
  await saveActiveMusicButtons(current);
  musicFormVisible.value = false;
}

// Delete confirm dialog (music)
const musicConfirmVisible = ref(false);
const pendingDeleteMusicId = ref<string | null>(null);

function requestDeleteMusic(btn: MusicButton) {
  pendingDeleteMusicId.value = btn.id;
  musicConfirmVisible.value = true;
}

async function confirmDeleteMusic() {
  if (pendingDeleteMusicId.value) {
    if (playingMusicId.value === pendingDeleteMusicId.value) {
      stopMusic();
    }
    await saveActiveMusicButtons(
      musicButtons.value.filter((b) => b.id !== pendingDeleteMusicId.value),
    );
  }
  musicConfirmVisible.value = false;
  pendingDeleteMusicId.value = null;
}

function cancelDeleteMusic() {
  musicConfirmVisible.value = false;
  pendingDeleteMusicId.value = null;
}

const pendingDeleteMusicLabel = () =>
  musicButtons.value.find((b) => b.id === pendingDeleteMusicId.value)?.label ?? '';

// Export / Import
interface ExportData {
  buttons: LinkButton[];
  musicButtons: MusicButton[];
}

async function exportButtons() {
  const path = await dialogSave({
    title: 'Export profile',
    defaultPath: 'dndj-export.dndj',
    filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
  });
  if (!path) return;
  const data: ExportData = {
    buttons: buttons.value,
    musicButtons: musicButtons.value,
  };
  try {
    await invoke('export_zip', {
      destPath: path,
      buttonsJson: JSON.stringify(data),
    });
  } catch (e) {
    console.error('Export failed:', e);
    alert('Export failed: ' + e);
  }
}

async function importButtons() {
  const path = await dialogOpen({
    title: 'Import into profile',
    multiple: false,
    filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
  });
  if (!path) return;
  try {
    const result = await invoke<{ buttons: LinkButton[]; musicButtons: MusicButton[] }>(
      'import_zip',
      { srcPath: path as string },
    );

    const btnMap = new Map(buttons.value.map((b) => [b.id, b]));
    for (const b of result.buttons) {
      if (b.id && typeof b.label === 'string') btnMap.set(b.id, b);
    }
    await saveActiveButtons([...btnMap.values()]);

    const musicMap = new Map(musicButtons.value.map((b) => [b.id, b]));
    for (const b of result.musicButtons) {
      if (b.id && typeof b.label === 'string' && typeof b.youtubeUrl === 'string') {
        musicMap.set(b.id, b);
      }
    }
    await saveActiveMusicButtons([...musicMap.values()]);
  } catch (e) {
    console.error('Import failed:', e);
    alert('Import failed: ' + e);
  }
}

// Window launcher
const viewerWindows = new Map<number, WebviewWindow>();

function viewerLabel(monitorIndex: number): string {
  return `viewer-${monitorIndex}`;
}

function buildViewerUrl(btn: LinkButton): string {
  if (btn.imageMode && btn.imagePath) {
    const encoded = btoa(unescape(encodeURIComponent(btn.imagePath)));
    const base = window.location.origin;
    return `${base}/image-viewer.html?src=${encoded}`;
  }
  return btn.url;
}

async function launchButton(btn: LinkButton) {
  const monitorIndex = btn.monitorIndex;
  const monitor = monitors.value[monitorIndex];
  const label = viewerLabel(monitorIndex);
  const existing = viewerWindows.get(monitorIndex);
  const viewerUrl = buildViewerUrl(btn);

  if (existing) {
    try {
      await invoke('navigate_webview', { label, url: viewerUrl });
      await existing.setFullscreen(btn.fullscreen);
      await existing.setFocus();
    } catch (e) {
      console.error('navigate failed, recreating window:', e);
      viewerWindows.delete(monitorIndex);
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
  });

  viewerWindows.set(monitorIndex, win);
  win.once('tauri://created', () => console.log(`viewer ${label} created`));
  win.once('tauri://error', (e) => {
    console.error(`viewer ${label} error:`, e);
    win.close();
    viewerWindows.delete(monitorIndex);
  });
  win.once('tauri://destroyed', () => viewerWindows.delete(monitorIndex));
}

// Music player
const playingMusicId = ref<string | null>(null);
const isPaused = ref(false);
const volume = ref(80);
const isMuted = ref(false);
const isLooping = ref(false);
const musicEmbedSrc = ref('');
const musicIframeEl = ref<HTMLIFrameElement | null>(null);

function ytCmd(func: string, args: unknown[] = []) {
  const iframe = musicIframeEl.value;
  if (!iframe?.contentWindow) return;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    '*',
  );
}

function extractVideoId(url: string): string | null {
  const m = url.match(/[?&]v=([\w-]+)/) || url.match(/youtu\.be\/([\w-]+)/);
  return m ? m[1] : null;
}

function buildEmbedUrl(videoId: string): string {
  const loopParams = isLooping.value ? `&loop=1&playlist=${videoId}` : '';
  return (
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?enablejsapi=1&autoplay=1&mute=1&controls=1&rel=0${loopParams}`
  );
}

function onIframeLoad() {
  setTimeout(() => {
    ytCmd('setVolume', [volume.value]);
    if (isMuted.value) {
      ytCmd('mute');
    } else {
      ytCmd('unMute');
    }
  }, 300);
}

function playMusic(btn: MusicButton) {
  const videoId = extractVideoId(btn.youtubeUrl);
  if (!videoId) return;
  if (playingMusicId.value === btn.id && isPaused.value) {
    isPaused.value = false;
    ytCmd('playVideo');
    return;
  }
  playingMusicId.value = btn.id;
  isPaused.value = false;
  musicEmbedSrc.value = buildEmbedUrl(videoId);
}

function stopMusic() {
  playingMusicId.value = null;
  isPaused.value = false;
  musicEmbedSrc.value = '';
}

function togglePause() {
  if (!playingMusicId.value) return;
  isPaused.value = !isPaused.value;
  ytCmd(isPaused.value ? 'pauseVideo' : 'playVideo');
}

function setVolume(val: number) {
  volume.value = val;
  if (isMuted.value && val > 0) {
    isMuted.value = false;
    ytCmd('unMute');
  }
  ytCmd('setVolume', [val]);
}

function toggleMute() {
  isMuted.value = !isMuted.value;
  ytCmd(isMuted.value ? 'mute' : 'unMute');
  if (!isMuted.value) ytCmd('setVolume', [volume.value]);
}

function toggleLoop() {
  isLooping.value = !isLooping.value;
  if (playingMusicId.value) {
    const btn = musicButtons.value.find((b) => b.id === playingMusicId.value);
    if (btn) {
      const videoId = extractVideoId(btn.youtubeUrl);
      if (videoId) {
        isPaused.value = false;
        musicEmbedSrc.value = buildEmbedUrl(videoId);
      }
    }
  }
}

const currentTrackLabel = computed(() => {
  if (!playingMusicId.value) return null;
  return musicButtons.value.find((b) => b.id === playingMusicId.value)?.label ?? null;
});

// Monitor change detection
function monitorKey(ms: Monitor[]): string {
  return ms
    .map((m) => `${m.name}:${m.position.x},${m.position.y}:${m.size.width}x${m.size.height}`)
    .sort()
    .join('|');
}

async function handleMonitorChange(next: Monitor[]) {
  const prev = monitors.value;
  monitors.value = next;
  for (const [idx, win] of viewerWindows) {
    const prevMon = prev[idx];
    const nextMon = next[idx];
    const monitorGone =
      !nextMon ||
      (prevMon &&
        (prevMon.position.x !== nextMon.position.x ||
          prevMon.position.y !== nextMon.position.y));
    if (monitorGone) {
      try { await win.close(); } catch { /* already closed */ }
      viewerWindows.delete(idx);
    }
  }
}

let monitorPollId: ReturnType<typeof setInterval> | null = null;

// Lifecycle
// Debug
async function clearAllData() {
  if (!confirm('Clear ALL data? This will delete every profile and reset the app to a clean state.')) return;
  try {
    const store = await load(STORE_FILE);
    await store.clear();
    await store.save();
  } catch (e) {
    console.error('Failed to clear store:', e);
  }
  profiles.value = [];
  activeProfileId.value = null;
  const defaultProfile: Profile = { id: generateId(), name: 'Default', buttons: [], musicButtons: [] };
  profiles.value = [defaultProfile];
  await saveProfiles(profiles.value);
  await selectProfile(defaultProfile.id);
  stopMusic();
}

onMounted(async () => {
  const [profs, activeId, mons] = await Promise.all([
    loadProfiles(),
    loadActiveProfileId(),
    availableMonitors() as Promise<Monitor[]>,
  ]);

  monitors.value = mons;

  // Ensure there is always at least one profile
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
  activeProfileId.value = activeId && profs.some((p) => p.id === activeId)
    ? activeId
    : profs[0].id;

  let lastKey = monitorKey(monitors.value);
  monitorPollId = setInterval(async () => {
    const next = (await availableMonitors()) as Monitor[];
    const key = monitorKey(next);
    if (key !== lastKey) {
      lastKey = key;
      await handleMonitorChange(next);
    }
  }, 2000);
});

onUnmounted(() => {
  if (monitorPollId !== null) {
    clearInterval(monitorPollId);
    monitorPollId = null;
  }
});
</script>

<template>
  <main class="container" @click="closeDropdown">
    <!-- Fixed bottom music player -->
    <div class="music-player-bar">
      <div class="music-player-area" :class="{ 'music-player-area--visible': !!musicEmbedSrc }">
        <iframe
          v-if="musicEmbedSrc"
          ref="musicIframeEl"
          :src="musicEmbedSrc"
          class="music-iframe"
          allow="autoplay; encrypted-media"
          allowfullscreen
          frameborder="0"
          @load="onIframeLoad"
        />
        <div v-else class="music-player-placeholder">
          <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.25">
            <path d="M9 18V5l12-2v13"/>
            <circle cx="6" cy="18" r="3"/>
            <circle cx="18" cy="16" r="3"/>
          </svg>
        </div>
      </div>
      <div class="player-controls" :class="{ 'player-controls--active': !!playingMusicId }">
        <div class="now-playing">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 18V5l12-2v13"/>
            <circle cx="6" cy="18" r="3"/>
            <circle cx="18" cy="16" r="3"/>
          </svg>
          <span class="now-playing-label">{{ currentTrackLabel ?? 'Nothing playing' }}</span>
        </div>
        <div class="controls-row">
          <button class="ctrl-btn" :title="isPaused ? 'Resume' : 'Pause'" :disabled="!playingMusicId" @click="togglePause">
            <svg v-if="!isPaused" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1"/>
              <rect x="14" y="4" width="4" height="16" rx="1"/>
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5 3 19 12 5 21 5 3"/>
            </svg>
          </button>
          <button class="ctrl-btn ctrl-btn--stop" title="Stop" :disabled="!playingMusicId" @click="stopMusic">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="4" y="4" width="16" height="16" rx="2"/>
            </svg>
          </button>
          <button class="ctrl-btn" title="Loop" :class="{ 'ctrl-btn--active': isLooping }" @click="toggleLoop">
            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="17 1 21 5 17 9"/>
              <path d="M3 11V9a4 4 0 0 1 4-4h14"/>
              <polyline points="7 23 3 19 7 15"/>
              <path d="M21 13v2a4 4 0 0 1-4 4H3"/>
            </svg>
          </button>
          <button class="ctrl-btn" :title="isMuted ? 'Unmute' : 'Mute'" :class="{ 'ctrl-btn--muted': isMuted }" @click="toggleMute">
            <svg v-if="!isMuted" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <line x1="23" y1="9" x2="17" y2="15"/>
              <line x1="17" y1="9" x2="23" y2="15"/>
            </svg>
          </button>
          <div class="volume-wrap">
            <input class="volume-slider" type="range" min="0" max="100" step="1" :value="volume" @input="setVolume(Number(($event.target as HTMLInputElement).value))" title="Volume" />
            <span class="volume-label">{{ isMuted ? 0 : volume }}%</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Header bar -->
    <div class="topbar">
      <span class="app-title">DnDj</span>

      <!-- Profile dropdown -->
      <div class="profile-dropdown-wrap" @click.stop>
        <button class="profile-trigger" @click="toggleDropdown">
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
          <span class="profile-trigger-name">{{ activeProfile?.name ?? 'No profile' }}</span>
          <svg class="profile-trigger-caret" :class="{ 'profile-trigger-caret--open': profileDropdownOpen }" xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </button>

        <div v-if="profileDropdownOpen" class="profile-dropdown">
          <div class="profile-dropdown-list">
            <button
              v-for="p in profiles"
              :key="p.id"
              class="profile-dropdown-item"
              :class="{ 'profile-dropdown-item--active': activeProfileId === p.id }"
              @click="selectProfile(p.id)"
            >
              <span class="profile-dropdown-item-name">{{ p.name }}</span>
              <span class="profile-dropdown-item-actions">
                <span
                  class="profile-item-btn"
                  title="Rename"
                  role="button"
                  tabindex="0"
                  @click.stop="openEditProfile(p)"
                  @keydown.enter.stop="openEditProfile(p)"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </span>
                <span
                  v-if="profiles.length > 1"
                  class="profile-item-btn profile-item-btn--danger"
                  title="Delete"
                  role="button"
                  tabindex="0"
                  @click.stop="requestDeleteProfile(p)"
                  @keydown.enter.stop="requestDeleteProfile(p)"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                    <path d="M10 11v6M14 11v6"/>
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                  </svg>
                </span>
              </span>
            </button>
          </div>
          <div class="profile-dropdown-footer">
            <button class="profile-new-btn" @click.stop="openCreateProfile">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              New profile
            </button>
          </div>
        </div>
      </div>

      <div class="topbar-actions">
        <span class="monitor-count">{{ monitors.length }} monitor{{ monitors.length !== 1 ? 's' : '' }}</span>
        <button class="btn-refresh" title="Refresh monitors" @click="refreshMonitors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10"/>
            <polyline points="1 20 1 14 7 14"/>
            <path d="M3.51 9a9 9 0 0 1 14.36-3.36L23 10M1 14l5.13 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
        </button>
        <button class="btn-icon-toolbar" title="Import into profile" @click="importButtons">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </button>
        <button class="btn-icon-toolbar" title="Export profile" @click="exportButtons">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
        </button>
        <button class="btn-icon-toolbar btn-debug-clear" title="[DEBUG] Clear all data" @click="clearAllData">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6M14 11v6"/>
            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Two-column body -->
    <div class="columns">

      <!-- Left: Scene buttons -->
      <div class="column column--scenes">
        <div class="column-header">
          <span class="column-title">Scenes</span>
          <button class="btn-add" title="New scene" @click="openCreate">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
        </div>
        <div class="btn-list">
          <ButtonCard
            v-for="btn in buttons"
            :key="btn.id"
            :button="btn"
            @launch="launchButton"
            @edit="openEdit"
            @delete="requestDelete"
          />
          <div v-if="!buttons.length" class="empty-state">
            No scenes yet. Press <strong>+</strong> to create one.
          </div>
        </div>
      </div>

      <!-- Right: Music -->
      <div class="column column--music">
        <div class="column-header">
          <span class="column-title">Music</span>
          <button class="btn-add-small" title="New track" @click="openCreateMusic">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
        </div>

        <!-- Track list -->
        <div class="btn-list">
          <MusicCard
            v-for="m in musicButtons"
            :key="m.id"
            :button="m"
            :is-playing="playingMusicId === m.id"
            @play="playMusic"
            @edit="openEditMusic"
            @delete="requestDeleteMusic"
          />
          <div v-if="!musicButtons.length" class="empty-state">
            No tracks yet. Press <strong>+</strong> to add one.
          </div>
        </div>

      </div>

    </div>
  </main>

  <!-- Scene form modal -->
  <ButtonFormModal
    :visible="formVisible"
    :monitors="monitors"
    :initial="editingButton"
    @save="handleSave"
    @close="formVisible = false"
  />

  <!-- Scene delete confirm -->
  <ConfirmDialog
    :visible="confirmVisible"
    title="Delete scene?"
    :message="`'${pendingDeleteLabel()}' will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDelete"
    @cancel="cancelDelete"
  />

  <!-- Music form modal -->
  <MusicFormModal
    :visible="musicFormVisible"
    :initial="editingMusic"
    @save="handleSaveMusic"
    @close="musicFormVisible = false"
  />

  <!-- Music delete confirm -->
  <ConfirmDialog
    :visible="musicConfirmVisible"
    title="Delete track?"
    :message="`'${pendingDeleteMusicLabel()}' will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDeleteMusic"
    @cancel="cancelDeleteMusic"
  />

  <!-- Profile form modal -->
  <ProfileFormModal
    :visible="profileFormVisible"
    :initial="editingProfile"
    @save="handleSaveProfile"
    @close="profileFormVisible = false"
  />

  <!-- Profile delete confirm -->
  <ConfirmDialog
    :visible="profileConfirmVisible"
    title="Delete profile?"
    :message="`'${pendingDeleteProfileLabel()}' and all its scenes & tracks will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDeleteProfile"
    @cancel="cancelDeleteProfile"
  />
</template>

<style scoped>
/* в”Ђв”Ђ Top bar в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 18px;
  border-bottom: 1px solid rgba(0,0,0,0.08);
  background: inherit;
  z-index: 10;
  gap: 10px;
}

.app-title {
  font-weight: 700;
  font-size: 1.1em;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.monitor-count {
  font-size: 0.8em;
  color: #888;
}

/* в”Ђв”Ђ Profile dropdown в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
.profile-dropdown-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  max-width: 220px;
}

.profile-trigger {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 0.85em;
  font-weight: 600;
  background: rgba(0,0,0,0.05);
  border: 1px solid rgba(0,0,0,0.08);
  box-shadow: none;
  color: inherit;
  cursor: pointer;
  text-align: left;
  overflow: hidden;
}

.profile-trigger:hover {
  border-color: #396cd8;
  background: rgba(57,108,216,0.07);
}

.profile-trigger-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-trigger-caret {
  flex-shrink: 0;
  transition: transform 0.18s;
}

.profile-trigger-caret--open {
  transform: rotate(180deg);
}

.profile-dropdown {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  min-width: 200px;
  max-width: 280px;
  background: #fff;
  border: 1px solid rgba(0,0,0,0.1);
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.14);
  z-index: 200;
  overflow: hidden;
}

.profile-dropdown-list {
  max-height: 220px;
  overflow-y: auto;
  padding: 4px 0;
}

.profile-dropdown-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 8px 12px;
  font-size: 0.88em;
  font-weight: 500;
  background: transparent;
  border: none;
  border-radius: 0;
  box-shadow: none;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.profile-dropdown-item:hover {
  background: rgba(57,108,216,0.07);
  border-color: transparent;
}

.profile-dropdown-item--active {
  background: rgba(57,108,216,0.10);
  color: #396cd8;
  font-weight: 700;
}

.profile-dropdown-item--active:hover {
  background: rgba(57,108,216,0.15);
  border-color: transparent;
}

.profile-dropdown-item-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-dropdown-item-actions {
  display: none;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.profile-dropdown-item:hover .profile-dropdown-item-actions,
.profile-dropdown-item--active .profile-dropdown-item-actions {
  display: inline-flex;
}

.profile-item-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 5px;
  opacity: 0.6;
  transition: opacity 0.12s, background 0.12s;
  cursor: pointer;
}

.profile-item-btn:hover {
  opacity: 1;
  background: rgba(57,108,216,0.15);
}

.profile-item-btn--danger:hover {
  background: rgba(216,70,70,0.15);
  color: #d84646;
  opacity: 1;
}

.profile-dropdown-footer {
  border-top: 1px solid rgba(0,0,0,0.07);
  padding: 4px;
}

.profile-new-btn {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 7px 10px;
  font-size: 0.84em;
  font-weight: 600;
  background: transparent;
  border: none;
  border-radius: 7px;
  box-shadow: none;
  color: #396cd8;
  cursor: pointer;
}

.profile-new-btn:hover {
  background: rgba(57,108,216,0.08);
  border-color: transparent;
}

/* в”Ђв”Ђ Toolbar buttons в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
.btn-refresh,
.btn-add,
.btn-icon-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.btn-add {
  background: #396cd8;
  color: #fff;
  border-color: #396cd8;
}

.btn-add:hover {
  background: #2a55b8;
  border-color: #2a55b8;
}

.btn-debug-clear {
  color: #d84646;
  border-color: rgba(216,70,70,0.3);
}

.btn-debug-clear:hover {
  background: rgba(216,70,70,0.1);
  border-color: #d84646;
}

/* в”Ђв”Ђ Two-column layout в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex: 1;
  min-height: 0;
}

.column {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.column--scenes {
  border-right: 1px solid rgba(0,0,0,0.08);
}

.column-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 18px 6px;
  gap: 8px;
}

.column-title {
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: #999;
}

.btn-add-small {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: #396cd8;
  color: #fff;
  border-color: #396cd8;
}

.btn-add-small:hover {
  background: #2a55b8;
  border-color: #2a55b8;
}

/* Shared list */
.btn-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px;
  overflow-y: auto;
  flex: 1;
}

.empty-state {
  color: #999;
  font-size: 0.9em;
  text-align: center;
  padding: 32px 0;
}

/* Inline music player */
.music-player-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 100;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  border-top: 1px solid rgba(0,0,0,0.10);
  background: #f6f6f6;
  box-shadow: 0 -2px 12px rgba(0,0,0,0.08);
}

.music-player-area {
  flex-shrink: 0;
  width: 240px;
  height: 135px;
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.music-iframe {
  width: 100%;
  height: 100%;
  display: block;
  border: none;
}

.music-player-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  width: 100%;
  height: 100%;
}

/* Player controls */
.player-controls {
  padding: 10px 16px 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  flex: 1;
  background: rgba(0,0,0,0.015);
}

.player-controls--active .now-playing-label {
  color: #22a84a;
}

.now-playing {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #888;
}

.now-playing-label {
  font-size: 0.8em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.controls-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ctrl-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 7px;
  flex-shrink: 0;
}

.ctrl-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.ctrl-btn--stop { color: #d84646; }
.ctrl-btn--stop:hover:not(:disabled) {
  border-color: #d84646;
  background: rgba(216,70,70,0.1);
}
.ctrl-btn--muted { color: #d84646; }
.ctrl-btn--active { color: #396cd8; }

.volume-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
}

.volume-slider {
  flex: 1;
  height: 4px;
  accent-color: #396cd8;
  cursor: pointer;
  padding: 0;
  border: none;
  box-shadow: none;
  background: transparent;
}

.volume-label {
  font-size: 0.75em;
  color: #888;
  min-width: 32px;
  text-align: right;
}

/* Dark mode */
@media (prefers-color-scheme: dark) {
  .column--scenes { border-right-color: rgba(255,255,255,0.08); }
  .topbar { border-bottom-color: rgba(255,255,255,0.08); }
  .music-player-bar {
    background: #242424;
    border-top-color: rgba(255,255,255,0.08);
    box-shadow: 0 -2px 12px rgba(0,0,0,0.3);
  }
  .player-controls {
    background: rgba(255,255,255,0.03);
  }
  .profile-trigger {
    background: rgba(255,255,255,0.06);
    border-color: rgba(255,255,255,0.1);
  }
  .profile-trigger:hover { background: rgba(57,108,216,0.15); }
  .profile-dropdown {
    background: #242424;
    border-color: rgba(255,255,255,0.1);
    box-shadow: 0 8px 24px rgba(0,0,0,0.4);
  }
  .profile-dropdown-footer { border-top-color: rgba(255,255,255,0.08); }
  .profile-dropdown-item:hover { background: rgba(57,108,216,0.15); }
  .profile-dropdown-item--active { background: rgba(57,108,216,0.18); }
}
</style>
<style>
:root {
  font-family: Inter, Avenir, Helvetica, Arial, sans-serif;
  font-size: 16px;
  line-height: 24px;
  font-weight: 400;
  color: #0f0f0f;
  background-color: #f6f6f6;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  -webkit-text-size-adjust: 100%;
}

.container {
  margin: 0;
  padding-top: 0;
  padding-bottom: 135px;
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

.row { display: flex; justify-content: center; }

a { font-weight: 500; color: #646cff; text-decoration: inherit; }
a:hover { color: #535bf2; }
h1 { text-align: center; }

input, button {
  border-radius: 8px;
  border: 1px solid transparent;
  padding: 0.6em 1.2em;
  font-size: 1em;
  font-weight: 500;
  font-family: inherit;
  color: #0f0f0f;
  background-color: #ffffff;
  transition: border-color 0.25s;
  box-shadow: 0 2px 2px rgba(0, 0, 0, 0.2);
}

button { cursor: pointer; }
button:hover { border-color: #396cd8; }
button:active { border-color: #396cd8; background-color: #e8e8e8; }
input, button { outline: none; }

@media (prefers-color-scheme: dark) {
  :root { color: #f6f6f6; background-color: #2f2f2f; }
  a:hover { color: #24c8db; }
  input, button { color: #ffffff; background-color: #0f0f0f98; }
  button:active { background-color: #0f0f0f69; }
}
</style>
