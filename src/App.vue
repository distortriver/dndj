<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import type { LinkButton, Monitor } from './types';
import ButtonCard from './components/ButtonCard.vue';
import ButtonFormModal from './components/ButtonFormModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';

// ── Monitors ──────────────────────────────────────────────
const monitors = ref<Monitor[]>([]);

async function refreshMonitors() {
  monitors.value = (await availableMonitors()) as Monitor[];
}

// ── Persistent buttons (localStorage) ────────────────────
const STORAGE_KEY = 'dndj_buttons';

function loadButtons(): LinkButton[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LinkButton[]) : [];
  } catch {
    return [];
  }
}

function saveButtons(btns: LinkButton[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(btns));
}

const buttons = ref<LinkButton[]>(loadButtons());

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

function handleSave(data: Omit<LinkButton, 'id'>) {
  if (editingButton.value) {
    const idx = buttons.value.findIndex((b) => b.id === editingButton.value!.id);
    if (idx !== -1) {
      buttons.value[idx] = { ...data, id: editingButton.value.id };
    }
  } else {
    buttons.value.push({ ...data, id: generateId() });
  }
  saveButtons(buttons.value);
  formVisible.value = false;
}

// ── Delete confirm dialog ─────────────────────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: LinkButton) {
  pendingDeleteId.value = btn.id;
  confirmVisible.value = true;
}

function confirmDelete() {
  if (pendingDeleteId.value) {
    buttons.value = buttons.value.filter((b) => b.id !== pendingDeleteId.value);
    saveButtons(buttons.value);
  }
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

function cancelDelete() {
  confirmVisible.value = false;
  pendingDeleteId.value = null;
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

// ── Lifecycle ─────────────────────────────────────────────
onMounted(async () => {
  monitors.value = (await availableMonitors()) as Monitor[];
});

// Computed label for delete dialog
const pendingDeleteLabel = () =>
  buttons.value.find((b) => b.id === pendingDeleteId.value)?.label ?? '';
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
      <div v-if="!buttons.length" class="empty-state">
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
.btn-add {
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