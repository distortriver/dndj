<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { load } from '@tauri-apps/plugin-store';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';
import { writeTextFile, readTextFile } from '@tauri-apps/plugin-fs';
import type { LinkButton, Monitor } from './types';
import ButtonCard from './components/ButtonCard.vue';
import ButtonFormModal from './components/ButtonFormModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';

// ── Monitors ──────────────────────────────────────────────
const monitors = ref<Monitor[]>([]);

async function refreshMonitors() {
  monitors.value = (await availableMonitors()) as Monitor[];
}

// ── Persistent buttons (tauri-plugin-store) ───────────────
const STORE_FILE = 'dndj.json';
const STORE_KEY = 'buttons';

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

const buttons = ref<LinkButton[]>();

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ── Form modal ────────────────────────────────────────────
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
    const idx = buttons.value!.findIndex((b) => b.id === editingButton.value!.id);
    if (idx !== -1) {
      buttons.value![idx] = { ...data, id: editingButton.value.id };
    }
  } else {
    buttons.value!.push({ ...data, id: generateId() });
  }
  await saveButtons(buttons.value!);
  formVisible.value = false;
}

// ── Delete confirm dialog ─────────────────────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: LinkButton) {
  pendingDeleteId.value = btn.id;
  confirmVisible.value = true;
}

async function confirmDelete() {
  if (pendingDeleteId.value) {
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

// ── Export / Import ────────────────────────────────────────
async function exportButtons() {
  const path = await dialogSave({
    title: 'Export buttons',
    defaultPath: 'dndj-buttons.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (!path) return;
  await writeTextFile(path, JSON.stringify(buttons.value ?? [], null, 2));
}

async function importButtons() {
  const path = await dialogOpen({
    title: 'Import buttons',
    multiple: false,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (!path) return;
  try {
    const text = await readTextFile(path as string);
    const parsed = JSON.parse(text) as LinkButton[];
    if (!Array.isArray(parsed)) throw new Error('Invalid format');
    // Merge: overwrite existing by id, append new ones
    const map = new Map((buttons.value ?? []).map((b) => [b.id, b]));
    for (const btn of parsed) {
      if (btn.id && typeof btn.label === 'string' && typeof btn.url === 'string') {
        map.set(btn.id, btn);
      }
    }
    buttons.value = [...map.values()];
    await saveButtons(buttons.value);
  } catch (e) {
    console.error('Import failed:', e);
    alert('Import failed: invalid JSON file.');
  }
}

// ── Window launcher ───────────────────────────────────────
const viewerWindows = new Map<number, WebviewWindow>();

function viewerLabel(monitorIndex: number): string {
  return `viewer-${monitorIndex}`;
}

async function launchButton(btn: LinkButton) {
  const monitorIndex = btn.monitorIndex;
  const monitor = monitors.value[monitorIndex];
  const label = viewerLabel(monitorIndex);
  const existing = viewerWindows.get(monitorIndex);

  if (existing) {
    try {
      await invoke('navigate_webview', { label, url: btn.url });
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
    url: btn.url,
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

// ── Monitor change detection ───────────────────────────────
// Serialise a monitor list to a stable string for change detection.
function monitorKey(ms: Monitor[]): string {
  return ms
    .map((m) => `${m.name}:${m.position.x},${m.position.y}:${m.size.width}x${m.size.height}`)
    .sort()
    .join('|');
}

async function handleMonitorChange(next: Monitor[]) {
  const prev = monitors.value;
  monitors.value = next;

  // Close viewer windows whose target monitor index no longer exists
  // or whose monitor position has changed (different physical display).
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
      } catch {
        // already closed
      }
      viewerWindows.delete(idx);
    }
  }
}

let monitorPollId: ReturnType<typeof setInterval> | null = null;

// ── Lifecycle ─────────────────────────────────────────────
onMounted(async () => {
  buttons.value = await loadButtons();
  monitors.value = (await availableMonitors()) as Monitor[];

  // Poll for monitor changes every 2 seconds.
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

// Computed label for delete dialog
const pendingDeleteLabel = () =>
  (buttons.value ?? []).find((b) => b.id === pendingDeleteId.value)?.label ?? '';
</script>

<template>
  <main class="container">
    <!-- Header bar -->
    <div class="topbar">
      <span class="app-title">dndj</span>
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
        <button class="btn-add" title="New button" @click="openCreate">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Button list -->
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
        No buttons yet. Press <strong>+</strong> to create one.
      </div>
    </div>
  </main>

  <!-- Form modal -->
  <ButtonFormModal
    :visible="formVisible"
    :monitors="monitors"
    :initial="editingButton"
    @save="handleSave"
    @close="formVisible = false"
  />

  <!-- Delete confirm -->
  <ConfirmDialog
    :visible="confirmVisible"
    title="Delete button?"
    :message="`'${pendingDeleteLabel()}' will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDelete"
    @cancel="cancelDelete"
  />
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(0,0,0,0.08);
  position: sticky;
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

.btn-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 18px;
}

.empty-state {
  color: #999;
  font-size: 0.9em;
  text-align: center;
  padding: 32px 0;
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
  min-height: 100vh;
}

.logo {
  height: 6em;
  padding: 1.5em;
  will-change: filter;
  transition: 0.75s;
}

.logo.tauri:hover {
  filter: drop-shadow(0 0 2em #24c8db);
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

#greet-input {
  margin-right: 5px;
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