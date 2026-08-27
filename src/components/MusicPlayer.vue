<script setup lang="ts">
import { ref } from "vue";
import { injectMusicPlayer } from "../composables/useMusicPlayer";

const {
    playingMusicId,
    currentTrackLabel,
    isPaused,
    volume,
    isMuted,
    isLooping,
    musicEmbedSrc,
    togglePause,
    stop,
    toggleLoop,
    toggleMute,
    setVolume,
    setYtCmd,
} = injectMusicPlayer();

const musicIframeEl = ref<HTMLIFrameElement | null>(null);

function ytCmd(func: string, args: unknown[] = []) {
    const iframe = musicIframeEl.value;
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

// Wire ytCmd bridge into the composable
setYtCmd(ytCmd);

function onIframeLoad() {
    setTimeout(() => {
        ytCmd("setVolume", [volume.value]);
        if (isMuted.value) {
            ytCmd("mute");
        } else {
            ytCmd("unMute");
        }
    }, 300);
}
</script>

<template>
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
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    style="opacity: 0.25"
                >
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                </svg>
            </div>
        </div>
        <div class="player-controls" :class="{ 'player-controls--active': !!playingMusicId }">
            <div class="now-playing">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                </svg>
                <span class="now-playing-label">{{ currentTrackLabel ?? "Nothing playing" }}</span>
            </div>
            <div class="controls-row">
                <button
                    class="ctrl-btn"
                    :title="isPaused ? 'Resume' : 'Pause'"
                    :disabled="!playingMusicId"
                    @click="togglePause"
                >
                    <svg
                        v-if="!isPaused"
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                    >
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                    <svg
                        v-else
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                    >
                        <polygon points="5 3 19 12 5 21 5 3" />
                    </svg>
                </button>
                <button
                    class="ctrl-btn ctrl-btn--stop"
                    title="Stop"
                    :disabled="!playingMusicId"
                    @click="stop"
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                    >
                        <rect x="4" y="4" width="16" height="16" rx="2" />
                    </svg>
                </button>
                <button
                    class="ctrl-btn"
                    title="Loop"
                    :class="{ 'ctrl-btn--active': isLooping }"
                    @click="toggleLoop"
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <polyline points="17 1 21 5 17 9" />
                        <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                        <polyline points="7 23 3 19 7 15" />
                        <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                    </svg>
                </button>
                <button
                    class="ctrl-btn"
                    :title="isMuted ? 'Unmute' : 'Mute'"
                    :class="{ 'ctrl-btn--muted': isMuted }"
                    @click="toggleMute"
                >
                    <svg
                        v-if="!isMuted"
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                    <svg
                        v-else
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <line x1="23" y1="9" x2="17" y2="15" />
                        <line x1="17" y1="9" x2="23" y2="15" />
                    </svg>
                </button>
                <div class="volume-wrap">
                    <input
                        class="volume-slider"
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        :value="volume"
                        title="Volume"
                        @input="setVolume(Number(($event.target as HTMLInputElement).value))"
                    />
                    <span class="volume-label">{{ isMuted ? 0 : volume }}%</span>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.music-player-bar {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 100;
    display: flex;
    flex-direction: row;
    align-items: stretch;
    border-top: 1px solid rgba(0, 0, 0, 0.1);
    background: #f6f6f6;
    box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.08);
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

.player-controls {
    padding: 10px 16px 12px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    flex: 1;
    background: rgba(0, 0, 0, 0.015);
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
    background: rgba(216, 70, 70, 0.1);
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

/* Dark mode */
@media (prefers-color-scheme: dark) {
    .music-player-bar {
        background: #242424;
        border-top-color: rgba(255, 255, 255, 0.08);
        box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.3);
    }
    .player-controls {
        background: rgba(255, 255, 255, 0.03);
    }
}
</style>
