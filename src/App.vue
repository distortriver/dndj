<script setup lang="ts">
import {onMounted, ref} from "vue";
import {invoke} from "@tauri-apps/api/core";
import {availableMonitors, Monitor} from '@tauri-apps/api/window';
import {WebviewWindow} from '@tauri-apps/api/webviewWindow'

const greetMsg = ref("");
const name = ref("");
const monitors = ref<Monitor[]>([]);

const VIEWER_LABEL = 'link-viewer';
let viewerWindow: WebviewWindow | null = null;

async function greet() {
  // Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
  greetMsg.value = await invoke("greet", { name: name.value });
}

async function refreshMonitors() {
  monitors.value = await availableMonitors();
}

async function openInNewWindow(link: string, monitor_num: number = 0) {
  console.log('clicked', link);

  if (viewerWindow) {
    // Window already exists — navigate to the new URL via Rust command
    try {
      await invoke('navigate_webview', { label: VIEWER_LABEL, url: link });
      await viewerWindow.setFocus();
    } catch (e) {
      console.error('navigate failed, recreating window:', e);
      viewerWindow = null;
      return openInNewWindow(link);
    }
    return;
  }

  // First time: create the window
  viewerWindow = new WebviewWindow(VIEWER_LABEL, {
    url: link,
    x: 0,
    y: 0,
    width: 800,
    height: 600,
    fullscreen: true,
  });

  await viewerWindow.once('tauri://created', () => {
    console.log('viewer window created');
  });

  await viewerWindow.once('tauri://error', (e) => {
    console.error('viewer window error:', e);
    viewerWindow?.close()
    viewerWindow = null;
  });

  // When the user closes the window, clear our reference
  await viewerWindow.once('tauri://destroyed', () => {
    console.log('viewer window closed');
    viewerWindow = null;
  });
}

onMounted(async () => {
  console.log(`the component is now mounted.`)
  const mon = await availableMonitors();
  console.log(mon);
  monitors.value = mon;
})
</script>

<template>
  <main class="container">
    <div class="row">
      <h4>Количество определённых мониторов: {{ monitors.length }}</h4>
      <button @click="refreshMonitors()">Обновить</button>
    </div>
    <div class="row">
      <div>
        <h2>Параметры основного окна</h2>
        <form>
          <label for="name">Name</label>
          <input id="name" v-model="name" />
        </form>
      </div>
      <div>
        <h2>Параметры второго окна</h2>
        <form>
          <label for="name">Name</label>
          <input id="fullscreen" />
        </form>
      </div>
    </div>
    <span @click="openInNewWindow('https://github.com/tauri-apps/tauri')">
      Open link in a new window
    </span>
    <span @click="openInNewWindow('https://github.com/tauri-apps/tauri/issues/9634')">
      Open other link in a new window
    </span>

    <form class="row" @submit.prevent="greet">
      <input id="greet-input" v-model="name" placeholder="Enter a name..." />
      <button type="submit">Greet</button>
    </form>
    <p>{{ greetMsg }}</p>
  </main>
</template>

<style scoped>
.logo.vite:hover {
  filter: drop-shadow(0 0 2em #747bff);
}

.logo.vue:hover {
  filter: drop-shadow(0 0 2em #249b73);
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