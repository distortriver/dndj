<script setup lang="ts">
import { ref, watch } from "vue";
import type { MusicButton } from "../types";

const props = defineProps<{
    visible: boolean;
    initial?: MusicButton | null;
}>();

const emit = defineEmits<{
    save: [button: Omit<MusicButton, "id">];
    close: [];
}>();

const label = ref("");
const youtubeUrl = ref("");

function reset() {
    if (props.initial) {
        label.value = props.initial.label;
        youtubeUrl.value = props.initial.youtubeUrl;
    } else {
        label.value = "";
        youtubeUrl.value = "";
    }
}

watch(
    () => props.visible,
    (v) => {
        if (v) reset();
    }
);

/** Convert any YouTube URL form to a plain watch URL for display / storage */
function normalizeYouTubeUrl(raw: string): string {
    const trimmed = raw.trim();
    // Already a standard watch link — return as-is
    if (/^https?:\/\/(www\.)?youtube\.com\/watch\?/.test(trimmed)) return trimmed;
    // youtu.be short link
    const short = trimmed.match(/^https?:\/\/youtu\.be\/([\w-]+)/);
    if (short) return `https://www.youtube.com/watch?v=${short[1]}`;
    return trimmed;
}

/** Extract the YouTube video ID from a URL */
function extractVideoId(url: string): string | null {
    const m = url.match(/[?&]v=([\w-]+)/) || url.match(/youtu\.be\/([\w-]+)/);
    return m ? m[1] : null;
}

const urlError = ref("");

function validate(): boolean {
    urlError.value = "";
    const norm = normalizeYouTubeUrl(youtubeUrl.value);
    if (!extractVideoId(norm)) {
        urlError.value = "Please enter a valid YouTube URL";
        return false;
    }
    return true;
}

function submit() {
    if (!label.value.trim() || !youtubeUrl.value.trim()) return;
    if (!validate()) return;
    emit("save", {
        label: label.value.trim(),
        youtubeUrl: normalizeYouTubeUrl(youtubeUrl.value),
    });
}

function onOverlayClick(e: MouseEvent) {
    if ((e.target as HTMLElement).classList.contains("modal-overlay")) {
        emit("close");
    }
}
</script>

<template>
    <Teleport to="body">
        <div v-if="props.visible" class="modal-overlay" @click="onOverlayClick">
            <div class="modal" role="dialog" aria-modal="true">
                <h2 class="modal-title">{{ props.initial ? "Edit Music" : "New Music" }}</h2>

                <div class="form-group">
                    <label for="music-label">Label</label>
                    <input
                        id="music-label"
                        v-model="label"
                        type="text"
                        placeholder="Epic Battle Theme"
                        autocomplete="off"
                    />
                </div>

                <div class="form-group">
                    <label for="music-url">YouTube URL</label>
                    <input
                        id="music-url"
                        v-model="youtubeUrl"
                        type="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        autocomplete="off"
                        :class="{ 'input-error': urlError }"
                        @input="urlError = ''"
                    />
                    <span v-if="urlError" class="error-msg">{{ urlError }}</span>
                </div>

                <div class="modal-actions">
                    <button type="button" class="btn-secondary" @click="emit('close')">
                        Cancel
                    </button>
                    <button
                        type="button"
                        class="btn-primary"
                        :disabled="!label.trim() || !youtubeUrl.trim()"
                        @click="submit"
                    >
                        {{ props.initial ? "Save" : "Create" }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<style scoped>
.modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
}

.modal {
    background: #fff;
    border-radius: 12px;
    padding: 28px 32px;
    width: 420px;
    max-width: calc(100vw - 40px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
    gap: 18px;
}

.modal-title {
    margin: 0;
    font-size: 1.2em;
    text-align: left;
}

.form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
    text-align: left;
}

label {
    font-size: 0.85em;
    font-weight: 600;
    color: #555;
}

input {
    width: 100%;
    padding: 0.5em 0.9em;
    font-size: 0.95em;
    border: 1px solid #ccc;
    border-radius: 7px;
    box-sizing: border-box;
}

input:focus {
    border-color: #396cd8;
    outline: none;
}

input.input-error {
    border-color: #d84646;
}

.error-msg {
    font-size: 0.8em;
    color: #d84646;
}

.modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 4px;
}

.btn-primary {
    background: #396cd8;
    color: #fff;
    border-color: #396cd8;
}

.btn-primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.btn-secondary {
    background: transparent;
    border-color: #ccc;
    color: #333;
}

@media (prefers-color-scheme: dark) {
    .modal {
        background: #1e1e1e;
        color: #f6f6f6;
    }

    label {
        color: #aaa;
    }

    input {
        background: #2a2a2a;
        color: #f6f6f6;
        border-color: #444;
    }

    input:focus {
        border-color: #396cd8;
    }

    .btn-secondary {
        color: #ccc;
        border-color: #555;
    }
}
</style>
