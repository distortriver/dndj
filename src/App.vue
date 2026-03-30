<script setup lang="ts">
import {onMounted, ref} from "vue";
import {invoke} from "@tauri-apps/api/core";
import {availableMonitors, Monitor} from '@tauri-apps/api/window';
import {WebviewWindow} from '@tauri-apps/api/webviewWindow'

const monitors = ref<Monitor[]>([]);
const selectedMonitorIndex = ref(0);

// One viewer window per monitor index
const viewerWindows = new Map<number, WebviewWindow>();

function viewerLabel(monitorIndex: number): string {
  return `viewer-${monitorIndex}`;
}

async function refreshMonitors() {
  monitors.value = await availableMonitors();
  if (selectedMonitorIndex.value >= monitors.value.length) {
    selectedMonitorIndex.value = 0;
  }
}

async function openInNewWindow(link: string) {
  const monitorIndex = selectedMonitorIndex.value;
  const monitor = monitors.value[monitorIndex];
  const label = viewerLabel(monitorIndex);
  const existing = viewerWindows.get(monitorIndex);

  if (existing) {
    // Window for this monitor already exists — just navigate it
    try {
      await invoke('navigate_webview', { label, url: link });
      await existing.setFocus();
    } catch (e) {
      console.error('navigate failed, recreating window:', e);
      viewerWindows.delete(monitorIndex);
      return openInNewWindow(link);
    }
    return;
  }

  // Create a new window on the selected monitor
  const x = monitor ? monitor.position.x / monitor.scaleFactor : 0;
  const y = monitor ? monitor.position.y / monitor.scaleFactor : 0;
  const width = monitor ? monitor.size.width / monitor.scaleFactor : 800;
  const height = monitor ? monitor.size.height / monitor.scaleFactor : 600;

  const win = new WebviewWindow(label, {
    url: link,
    x,
    y,
    width,
    height,
    fullscreen: true,
  });

  viewerWindows.set(monitorIndex, win);

  win.once('tauri://created', () => {
    console.log(`viewer window ${label} created`);
  });

  win.once('tauri://error', (e) => {
    console.error(`viewer window ${label} error:`, e);
    win.close();
    viewerWindows.delete(monitorIndex);
  });

  win.once('tauri://destroyed', () => {
    console.log(`viewer window ${label} closed`);
    viewerWindows.delete(monitorIndex);
  });
}

onMounted(async () => {
  monitors.value = await availableMonitors();
})
</script>

<template>
  <main class="container">
    <div class="row">
      <p>Monitors detected: {{ monitors.length }}</p>
      <button @click="refreshMonitors()">Refresh</button>
    </div>

    <div class="monitor-selector">
      <span>Open on monitor:</span>
      <button
        v-for="(monitor, index) in monitors"
        :key="index"
        :class="{ active: selectedMonitorIndex === index }"
        @click="selectedMonitorIndex = index"
      >
        {{ monitor.name ?? `Monitor ${index + 1}` }}
        ({{ monitor.size.width }}x{{ monitor.size.height }})
      </button>
    </div>

    <div class="row">
      <button @click="openInNewWindow('https://github.com/tauri-apps/tauri')">
        Open link in a new window
      </button>
      <button @click="openInNewWindow('https://github.com/tauri-apps/tauri/issues/9634')">
        Open other link in a new window
      </button>
    </div>
  </main>
</template>

<style scoped>
.monitor-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: center;
  margin: 12px 0;
  flex-wrap: wrap;
}

.monitor-selector button.active {
  border-color: #396cd8;
  background-color: #396cd8;
  color: #fff;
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
  padding-top: 10vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  text-align: center;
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