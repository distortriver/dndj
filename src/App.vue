<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { load } from '@tauri-apps/plugin-store';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';

import type { LinkButton, Monitor, MusicButton } from './types';
import ButtonCard from './components/ButtonCard.vue';
import ButtonFormModal from './components/ButtonFormModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import MusicCard from './components/MusicCard.vue';
import MusicFormModal from './components/MusicFormModal.vue';

// ── Monitors ──────────────────────────────────────────────
const monitors = ref<Monitor[]>([]);

async function refreshMonitors() {
  monitors.value = (await availableMonitors()) as Monitor[];
}

// ── Persistent buttons (tauri-plugin-store) ───────────────
const STORE_FILE = 'dndj.json';
const STORE_KEY = 'buttons';
const MUSIC_STORE_KEY = 'musicButtons';

async function loadButtons(): Promise<LinkButton[]> {
  try {
    const store = await load(STORE_FILE);
    const val = await store.get<LinkButton[]>(STORE_KEY);
    return val ?? [];
  } catch {
    return [];
  }
}

async function saveButtons(btns: LinkButton[]) {
  try {
    const store = await load(STORE_FILE);
    await store.set(STORE_KEY, btns);
    await store.save();
  } catch (e) {
    console.error('Failed to save buttons:', e);
  }
}

async function loadMusicButtons(): Promise<MusicButton[]> {
  try {
    const store = await load(STORE_FILE);
    const val = await store.get<MusicButton[]>(MUSIC_STORE_KEY);
    return val ?? [];
  } catch {
    return [];
  }
}

async function saveMusicButtons(btns: MusicButton[]) {
  try {
    const store = await load(STORE_FILE);
    await store.set(MUSIC_STORE_KEY, btns);
    await store.save();
  } catch (e) {
    console.error('Failed to save music buttons:', e);
  }
}

const buttons = ref<LinkButton[]>();
const musicButtons = ref<MusicButton[]>();

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ── Form modal (link buttons) ─────────────────────────────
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
  if (editingButton.value) {
    const prev = editingButton.value;
    // If the image changed (or mode switched away from image), delete the old image file
    if (prev.imageMode && prev.imagePath) {
      const imageChanged = data.imagePath !== prev.imagePath;
      const modeOff = !data.imageMode;
      if (imageChanged || modeOff) {
        invoke('delete_scene_image', { path: prev.imagePath }).catch(() => {});
      }
    }
    const idx = buttons.value!.findIndex((b) => b.id === prev.id);
    if (idx !== -1) {
      buttons.value![idx] = { ...data, id: prev.id };
    }
  } else {
    buttons.value!.push({ ...data, id: generateId() });
  }
  await saveButtons(buttons.value!);
  formVisible.value = false;
}

// ── Delete confirm dialog (link buttons) ──────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: LinkButton) {
  pendingDeleteId.value = btn.id;
  confirmVisible.value = true;
}

async function confirmDelete() {
  if (pendingDeleteId.value) {
    const btn = (buttons.value ?? []).find((b) => b.id === pendingDeleteId.value);
    if (btn?.imageMode && btn.imagePath) {
      invoke('delete_scene_image', { path: btn.imagePath }).catch(() => {});
    }
    buttons.value = buttons.value!.filter((b) => b.id !== pendingDeleteId.value);
    await saveButtons(buttons.value);
  }
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

function cancelDelete() {
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
  (buttons.value ?? []).find((b) => b.id === pendingDeleteId.value)?.label ?? '';

// ── Music form modal ──────────────────────────────────────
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
  if (editingMusic.value) {
    const idx = musicButtons.value!.findIndex((b) => b.id === editingMusic.value!.id);
    if (idx !== -1) {
      musicButtons.value![idx] = { ...data, id: editingMusic.value.id };
    }
  } else {
    musicButtons.value!.push({ ...data, id: generateId() });
  }
  await saveMusicButtons(musicButtons.value!);
  musicFormVisible.value = false;
}

// ── Delete confirm dialog (music) ─────────────────────────
const musicConfirmVisible = ref(false);
const pendingDeleteMusicId = ref<string | null>(null);

function requestDeleteMusic(btn: MusicButton) {
  pendingDeleteMusicId.value = btn.id;
  musicConfirmVisible.value = true;
}

async function confirmDeleteMusic() {
  if (pendingDeleteMusicId.value) {
    // Stop playback if the deleted item is currently playing
    if (playingMusicId.value === pendingDeleteMusicId.value) {
      stopMusic();
    }
    musicButtons.value = musicButtons.value!.filter((b) => b.id !== pendingDeleteMusicId.value);
    await saveMusicButtons(musicButtons.value);
  }
  musicConfirmVisible.value = false;
  pendingDeleteMusicId.value = null;
}

function cancelDeleteMusic() {
  musicConfirmVisible.value = false;
  pendingDeleteMusicId.value = null;
}

const pendingDeleteMusicLabel = () =>
  (musicButtons.value ?? []).find((b) => b.id === pendingDeleteMusicId.value)?.label ?? '';

// ── Export / Import ────────────────────────────────────────
interface ExportData {
  buttons: LinkButton[];
  musicButtons: MusicButton[];
}

async function exportButtons() {
  const path = await dialogSave({
    title: 'Export buttons',
    defaultPath: 'dndj-export.dndj',
    filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
  });
  if (!path) return;
  const data: ExportData = {
    buttons: buttons.value ?? [],
    musicButtons: musicButtons.value ?? [],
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
    title: 'Import buttons',
    multiple: false,
    filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
  });
  if (!path) return;
  try {
    const result = await invoke<{ buttons: LinkButton[]; musicButtons: MusicButton[] }>(
      'import_zip',
      { srcPath: path as string },
    );

    // Merge scene buttons
    const btnMap = new Map((buttons.value ?? []).map((b) => [b.id, b]));
    for (const b of result.buttons) {
      if (b.id && typeof b.label === 'string') {
        btnMap.set(b.id, b);
      }
    }
    buttons.value = [...btnMap.values()];
    await saveButtons(buttons.value);

    // Merge music buttons
    const musicMap = new Map((musicButtons.value ?? []).map((b) => [b.id, b]));
    for (const b of result.musicButtons) {
      if (b.id && typeof b.label === 'string' && typeof b.youtubeUrl === 'string') {
        musicMap.set(b.id, b);
      }
    }
    musicButtons.value = [...musicMap.values()];
    await saveMusicButtons(musicButtons.value);
  } catch (e) {
    console.error('Import failed:', e);
    alert('Import failed: ' + e);
  }
}

// ── Window launcher ───────────────────────────────────────
const viewerWindows = new Map<number, WebviewWindow>();

function viewerLabel(monitorIndex: number): string {
  return `viewer-${monitorIndex}`;
}

/** Build the URL that should be loaded in a viewer window for the given button. */
function buildViewerUrl(btn: LinkButton): string {
  if (btn.imageMode && btn.imagePath) {
    // Encode path as base64 so it survives the query string safely
    const encoded = btoa(unescape(encodeURIComponent(btn.imagePath)));
    // During dev the app is served from localhost:1420
    // In production it is served from tauri://localhost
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

// ── Music player ──────────────────────────────────────────
const playingMusicId = ref<string | null>(null);
const isPaused = ref(false);
const volume = ref(80);   // 0–100
const isMuted = ref(false);
const isLooping = ref(false);

/** The src currently loaded in the inline iframe (empty = no player shown) */
const musicEmbedSrc = ref('');

/** Template ref to the iframe element */
const musicIframeEl = ref<HTMLIFrameElement | null>(null);

/** Send a command to the YouTube IFrame Player API via postMessage */
function ytCmd(func: string, args: unknown[] = []) {
  const iframe = musicIframeEl.value;
  if (!iframe?.contentWindow) return;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    '*',
  );
}

/** Extract the YouTube video ID from various URL forms */
function extractVideoId(url: string): string | null {
  const m =
    url.match(/[?&]v=([\w-]+)/) ||
    url.match(/youtu\.be\/([\w-]+)/);
  return m ? m[1] : null;
}

/** Build a youtube-nocookie embed URL with JS API enabled */
function buildEmbedUrl(videoId: string): string {
  // enablejsapi=1  — required for postMessage control
  // mute=1         — start muted to avoid volume blast; we unmute after setting volume
  // autoplay=1     — start playing immediately
  // rel=0          — no related videos at end
  // loop=1         — loop the video (requires playlist param set to same videoId)
  const loopParams = isLooping.value ? `&loop=1&playlist=${videoId}` : '';
  return (
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?enablejsapi=1&autoplay=1&mute=1&controls=1&rel=0${loopParams}`
  );
}

/** Called once the iframe fires onload — apply initial volume then unmute */
function onIframeLoad() {
  // Set the correct volume first, then unmute — this prevents the brief full-volume blast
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

  const newSrc = buildEmbedUrl(videoId);

  // If the same track is clicked while paused — just resume, no reload
  if (playingMusicId.value === btn.id && isPaused.value) {
    isPaused.value = false;
    ytCmd('playVideo');
    return;
  }

  playingMusicId.value = btn.id;
  isPaused.value = false;
  musicEmbedSrc.value = newSrc;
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
  // Rebuild the embed URL so the loop parameter takes effect on the next load.
  // If a track is currently playing, reload it with the new loop setting.
  if (playingMusicId.value) {
    const btn = (musicButtons.value ?? []).find((b) => b.id === playingMusicId.value);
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
  return (musicButtons.value ?? []).find((b) => b.id === playingMusicId.value)?.label ?? null;
});

// ── Monitor change detection ───────────────────────────────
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
      try {
        await win.close();
      } catch { /* already closed */ }
      viewerWindows.delete(idx);
    }
  }
}

let monitorPollId: ReturnType<typeof setInterval> | null = null;

// ── Lifecycle ─────────────────────────────────────────────
onMounted(async () => {
  [buttons.value, musicButtons.value, monitors.value] = await Promise.all([
    loadButtons(),
    loadMusicButtons(),
    availableMonitors() as Promise<Monitor[]>,
  ]);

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
  <main class="container">
    <!-- Header bar -->
    <div class="topbar">
      <span class="app-title">DnDj</span>
      <div class="topbar-actions">
        <span class="monitor-count">{{ monitors.length }} monitor{{ monitors.length !== 1 ? 's' : '' }}</span>
        <button class="btn-refresh" title="Refresh monitors" @click="refreshMonitors">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10"/>
            <polyline points="1 20 1 14 7 14"/>
            <path d="M3.51 9a9 9 0 0 1 14.36-3.36L23 10M1 14l5.13 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
        </button>
        <button class="btn-icon-toolbar" title="Import buttons" @click="importButtons">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </button>
        <button class="btn-icon-toolbar" title="Export buttons" @click="exportButtons">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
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
          <button class="btn-add" title="New button" @click="openCreate">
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
          <div v-if="buttons && !buttons.length" class="empty-state">
            No scenes yet. Press <strong>+</strong> to create one.
          </div>
        </div>
      </div>

      <!-- Right: Music -->
      <div class="column column--music">
        <div class="column-header">
          <span class="column-title">Music</span>
          <button class="btn-add-small" title="New music" @click="openCreateMusic">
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
          <div v-if="musicButtons && !musicButtons.length" class="empty-state">
            No tracks yet. Press <strong>+</strong> to add one.
          </div>
        </div>

        <!-- Inline YouTube player -->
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

        <!-- Player controls -->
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
            <!-- Pause / Resume -->
            <button
              class="ctrl-btn"
              :title="isPaused ? 'Resume' : 'Pause'"
              :disabled="!playingMusicId"
              @click="togglePause"
            >
              <!-- Pause icon -->
              <svg v-if="!isPaused" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1"/>
                <rect x="14" y="4" width="4" height="16" rx="1"/>
              </svg>
              <!-- Resume icon -->
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5 3 19 12 5 21 5 3"/>
              </svg>
            </button>

            <!-- Stop -->
            <button
              class="ctrl-btn ctrl-btn--stop"
              title="Stop"
              :disabled="!playingMusicId"
              @click="stopMusic"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <rect x="4" y="4" width="16" height="16" rx="2"/>
              </svg>
            </button>

            <!-- Loop -->
            <button
              class="ctrl-btn"
              title="Loop"
              :class="{ 'ctrl-btn--active': isLooping }"
              @click="toggleLoop"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="17 1 21 5 17 9"/>
                <path d="M3 11V9a4 4 0 0 1 4-4h14"/>
                <polyline points="7 23 3 19 7 15"/>
                <path d="M21 13v2a4 4 0 0 1-4 4H3"/>
              </svg>
            </button>

            <!-- Mute -->
            <button
              class="ctrl-btn"
              :title="isMuted ? 'Unmute' : 'Mute'"
              :class="{ 'ctrl-btn--muted': isMuted }"
              @click="toggleMute"
            >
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

            <!-- Volume slider -->
            <div class="volume-wrap">
              <input
                class="volume-slider"
                type="range"
                min="0"
                max="100"
                step="1"
                :value="volume"
                @input="setVolume(Number(($event.target as HTMLInputElement).value))"
                title="Volume"
              />
              <span class="volume-label">{{ isMuted ? 0 : volume }}%</span>
            </div>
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
    title="Delete button?"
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
</template>

<style scoped>
/* ── Top bar ─────────────────────────────────────────────── */
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(0,0,0,0.08);
  top: 0;
  background: inherit;
  z-index: 10;
}

.app-title {
  font-weight: 700;
  font-size: 1.1em;
  letter-spacing: 0.04em;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.monitor-count {
  font-size: 0.8em;
  color: #888;
}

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

/* ── Two-column layout ───────────────────────────────────── */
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

/* ── Shared list ─────────────────────────────────────────── */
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

/* ── Inline music player ─────────────────────────────────── */
.music-player-area {
  flex-shrink: 0;
  height: 160px;
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
  border-top: 1px solid rgba(0,0,0,0.10);
  transition: height 0.2s;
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

/* ── Player controls ─────────────────────────────────────── */
.player-controls {
  padding: 10px 12px 12px;
  border-top: 1px solid rgba(0,0,0,0.08);
  display: flex;
  flex-direction: column;
  gap: 8px;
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

.ctrl-btn--stop {
  color: #d84646;
}

.ctrl-btn--stop:hover:not(:disabled) {
  border-color: #d84646;
  background: rgba(216,70,70,0.1);
}

.ctrl-btn--muted {
  color: #d84646;
}

.ctrl-btn--active {
  color: #396cd8;
}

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

/* ── Dark mode ───────────────────────────────────────────── */
@media (prefers-color-scheme: dark) {
  .column--scenes {
    border-right-color: rgba(255,255,255,0.08);
  }

  .topbar {
    border-bottom-color: rgba(255,255,255,0.08);
  }

  .player-controls {
    background: rgba(255,255,255,0.03);
    border-top-color: rgba(255,255,255,0.08);
  }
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
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

.row {
  display: flex;
  justify-content: center;
}

a {
  font-weight: 500;
  color: #646cff;
  text-decoration: inherit;
}

a:hover {
  color: #535bf2;
}

h1 {
  text-align: center;
}

input,
button {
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

button {
  cursor: pointer;
}

button:hover {
  border-color: #396cd8;
}
button:active {
  border-color: #396cd8;
  background-color: #e8e8e8;
}

input,
button {
  outline: none;
}

@media (prefers-color-scheme: dark) {
  :root {
    color: #f6f6f6;
    background-color: #2f2f2f;
  }

  a:hover {
    color: #24c8db;
  }

  input,
  button {
    color: #ffffff;
    background-color: #0f0f0f98;
  }
  button:active {
    background-color: #0f0f0f69;
  }
}
</style>
