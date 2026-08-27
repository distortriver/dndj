<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { clearStore } from "./composables/useStore";
import { useProfiles } from "./composables/useProfiles";
import { useMonitors } from "./composables/useMonitors";
import { useWindowLauncher } from "./composables/useWindowLauncher";
import { useMusicPlayer, provideMusicPlayer } from "./composables/useMusicPlayer";
import { provideEditMode } from "./composables/useEditMode";
import { provideActiveScenes } from "./composables/useActiveScenes";
import TopBar from "./components/TopBar.vue";
import MusicPlayer from "./components/MusicPlayer.vue";
import ScenesPanel from "./components/ScenesPanel.vue";
import MusicPanel from "./components/MusicPanel.vue";

// ── Composables ───────────────────────────────────────────
const {
    profiles,
    activeProfileId,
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
    init: initProfiles,
    reset: resetProfiles,
} = useProfiles();

const { monitors, viewerWindows, refresh: refreshMonitors } = useMonitors();
const { launchButton, activeScenes } = useWindowLauncher(monitors, viewerWindows);
provideActiveScenes(activeScenes);

const music = useMusicPlayer(musicButtons);
provideMusicPlayer(music);

// ── Global edit mode ──────────────────────────────────────
provideEditMode();

// ── Lifecycle ─────────────────────────────────────────────
function onKeyDown(e: KeyboardEvent) {
    // Use e.code for layout-independent detection (works with any keyboard language)
    if (e.code === "KeyL") {
        //rotateViewers();
    }
}

onMounted(() => {
    initProfiles();
    window.addEventListener("keydown", onKeyDown);
});

onUnmounted(() => {
    window.removeEventListener("keydown", onKeyDown);
});

// ── Clear all data ─────────────────────────────────────────
async function clearAllData() {
    try {
        await clearStore();
    } catch (e) {
        console.error(e);
    }
    music.stop();
    await resetProfiles();
}
</script>

<template>
    <main class="container">
        <MusicPlayer />

        <TopBar
            :monitors="monitors"
            :profiles="profiles"
            :active-profile-id="activeProfileId"
            :buttons="buttons"
            :music-buttons="musicButtons"
            :scene-groups="sceneGroups"
            :save-active-buttons="saveActiveButtons"
            :save-active-music-buttons="saveActiveMusicButtons"
            :save-active-scene-groups="saveActiveSceneGroups"
            @select-profile="selectProfile"
            @create-profile="createProfile"
            @rename-profile="renameProfile"
            @delete-profile="deleteProfile"
            @refresh-monitors="refreshMonitors"
            @clear-all-data="clearAllData"
        />

        <div class="columns">
            <ScenesPanel
                :buttons="buttons"
                :scene-groups="sceneGroups"
                @launch="launchButton"
                @save-buttons="saveActiveButtons"
                @save-groups="saveActiveSceneGroups"
            />
            <MusicPanel :music-buttons="musicButtons" @save="saveActiveMusicButtons" />
        </div>
    </main>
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
