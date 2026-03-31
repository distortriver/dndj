<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { load } from '@tauri-apps/plugin-store';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';

import type { LinkButton, Monitor, MusicButton, Profile } from './types';
import ButtonFormModal from './components/ButtonFormModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import MusicFormModal from './components/MusicFormModal.vue';
import ProfileFormModal from './components/ProfileFormModal.vue';
import TopBar from './components/TopBar.vue';
import MusicPlayer from './components/MusicPlayer.vue';
import ScenesPanel from './components/ScenesPanel.vue';
import MusicPanel from './components/MusicPanel.vue';

// ── Monitors ──────────────────────────────────────────────────────
const monitors = ref<Monitor[]>([]);

async function refreshMonitors() {
  monitors.value = (await availableMonitors()) as Monitor[];
}

// ── Persistent store ──────────────────────────────────────────────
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

// ── Profiles ──────────────────────────────────────────────────────
const profiles = ref<Profile[]>([]);
const activeProfileId = ref<string | null>(null);
const profileDropdownOpen = ref(false);

const activeProfile = computed<Profile | null>(() =>
  profiles.value.find((p) => p.id === activeProfileId.value) ?? null,
);

const buttons = computed(() => activeProfile.value?.buttons ?? []);
const musicButtons = computed(() => activeProfile.value?.musicButtons ?? []);

async function selectProfile(id: string) {
  activeProfileId.value = id;
  profileDropdownOpen.value = false;
  await saveActiveProfileId(id);
}

function closeDropdown() {
  profileDropdownOpen.value = false;
}

// ── Profile form modal ────────────────────────────────────────────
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

// ── Profile delete confirm ────────────────────────────────────────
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
      await selectProfile(profiles.value[0]?.id ?? '');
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

// ── Shared helpers ────────────────────────────────────────────────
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

// ── Scene (link button) form modal ────────────────────────────────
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

// ── Scene delete confirm ──────────────────────────────────────────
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

// ── Music form modal ──────────────────────────────────────────────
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

// ── Music delete confirm ──────────────────────────────────────────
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

// ── Export / Import ───────────────────────────────────────────────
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
  const data: ExportData = { buttons: buttons.value, musicButtons: musicButtons.value };
  try {
    await invoke('export_zip', { destPath: path, buttonsJson: JSON.stringify(data) });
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

// ── Window launcher ───────────────────────────────────────────────
const viewerWindows = new Map<number, WebviewWindow>();

function viewerLabel(monitorIndex: number): string {
  return `viewer-${monitorIndex}`;
}

function buildViewerUrl(btn: LinkButton): string {
  if (btn.imageMode && btn.imagePath) {
    const encoded = btoa(unescape(encodeURIComponent(btn.imagePath)));
    return `${window.location.origin}/image-viewer.html?src=${encoded}`;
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

  const win = new WebviewWindow(label, { url: viewerUrl, x, y, width, height, fullscreen: btn.fullscreen });
  viewerWindows.set(monitorIndex, win);
  win.once('tauri://created', () => console.log(`viewer ${label} created`));
  win.once('tauri://error', (e) => {
    console.error(`viewer ${label} error:`, e);
    win.close();
    viewerWindows.delete(monitorIndex);
  });
  win.once('tauri://destroyed', () => viewerWindows.delete(monitorIndex));
}

// ── Music player ──────────────────────────────────────────────────
const playingMusicId = ref<string | null>(null);
const isPaused = ref(false);
const volume = ref(80);
const isMuted = ref(false);
const isLooping = ref(false);
const musicEmbedSrc = ref('');
const musicPlayerRef = ref<InstanceType<typeof MusicPlayer> | null>(null);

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

function playMusic(btn: MusicButton) {
  const videoId = extractVideoId(btn.youtubeUrl);
  if (!videoId) return;
  if (playingMusicId.value === btn.id && isPaused.value) {
    isPaused.value = false;
    musicPlayerRef.value?.ytCmd('playVideo');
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
  musicPlayerRef.value?.ytCmd(isPaused.value ? 'pauseVideo' : 'playVideo');
}

function setVolume(val: number) {
  volume.value = val;
  if (isMuted.value && val > 0) {
    isMuted.value = false;
    musicPlayerRef.value?.ytCmd('unMute');
  }
  musicPlayerRef.value?.ytCmd('setVolume', [val]);
}

function toggleMute() {
  isMuted.value = !isMuted.value;
  musicPlayerRef.value?.ytCmd(isMuted.value ? 'mute' : 'unMute');
  if (!isMuted.value) musicPlayerRef.value?.ytCmd('setVolume', [volume.value]);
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

// ── Monitor change detection ──────────────────────────────────────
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

// ── Debug ─────────────────────────────────────────────────────────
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

// ── Lifecycle ─────────────────────────────────────────────────────
onMounted(async () => {
  const [profs, activeId, mons] = await Promise.all([
    loadProfiles(),
    loadActiveProfileId(),
    availableMonitors() as Promise<Monitor[]>,
  ]);

  monitors.value = mons;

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
    <MusicPlayer
      ref="musicPlayerRef"
      :playing-music-id="playingMusicId"
      :current-track-label="currentTrackLabel"
      :is-paused="isPaused"
      :volume="volume"
      :is-muted="isMuted"
      :is-looping="isLooping"
      :music-embed-src="musicEmbedSrc"
      @toggle-pause="togglePause"
      @stop-music="stopMusic"
      @toggle-loop="toggleLoop"
      @toggle-mute="toggleMute"
      @set-volume="setVolume"
    />

    <TopBar
      :monitors="monitors"
      :profiles="profiles"
      :active-profile-id="activeProfileId"
      :profile-dropdown-open="profileDropdownOpen"
      @toggle-dropdown="profileDropdownOpen = !profileDropdownOpen"
      @close-dropdown="closeDropdown"
      @select-profile="selectProfile"
      @open-create-profile="openCreateProfile"
      @open-edit-profile="openEditProfile"
      @request-delete-profile="requestDeleteProfile"
      @refresh-monitors="refreshMonitors"
      @import-buttons="importButtons"
      @export-buttons="exportButtons"
      @clear-all-data="clearAllData"
    />

    <div class="columns">
      <ScenesPanel
        :buttons="buttons"
        @open-create="openCreate"
        @launch="launchButton"
        @edit="openEdit"
        @request-delete="requestDelete"
      />
      <MusicPanel
        :music-buttons="musicButtons"
        :playing-music-id="playingMusicId"
        @open-create="openCreateMusic"
        @play="playMusic"
        @edit="openEditMusic"
        @request-delete="requestDeleteMusic"
      />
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
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex: 1;
  min-height: 0;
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
