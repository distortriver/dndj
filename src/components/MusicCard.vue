<script setup lang="ts">
import type { MusicButton } from "../types";

const props = defineProps<{
    button: MusicButton;
    isPlaying: boolean;
    editMode?: boolean;
}>();

const emit = defineEmits<{
    play: [button: MusicButton];
    edit: [button: MusicButton];
    delete: [button: MusicButton];
}>();
</script>

<template>
    <div class="music-card" :class="{ 'music-card--active': props.isPlaying }">
        <button
            class="music-btn-play"
            @click="emit('play', props.button)"
            :title="props.isPlaying ? 'Now playing' : 'Play'"
        >
            <!-- Playing indicator icon -->
            <span v-if="props.isPlaying" class="playing-icon">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                >
                    <rect x="3" y="4" width="4" height="16" rx="1" />
                    <rect x="10" y="4" width="4" height="16" rx="1" />
                    <rect x="17" y="4" width="4" height="16" rx="1" />
                </svg>
            </span>
            <!-- Music note icon -->
            <span v-else class="note-icon">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="13"
                    height="13"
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
            </span>
            <span class="music-label">{{ props.button.label }}</span>
        </button>
        <div v-if="props.editMode" class="music-actions">
            <button class="btn-icon btn-edit" title="Edit" @click="emit('edit', props.button)">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
            </button>
            <button
                class="btn-icon btn-delete"
                title="Delete"
                @click="emit('delete', props.button)"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6" />
                    <path d="M14 11v6" />
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                </svg>
            </button>
        </div>
    </div>
</template>

<style scoped>
.music-card {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 8px;
    transition: background 0.15s;
}

.music-card--active .music-btn-play {
    border-color: #22a84a;
    color: #22a84a;
    background: rgba(34, 168, 74, 0.08);
}

.music-btn-play {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 0.5em 0.9em;
    font-size: 0.95em;
    text-align: left;
    overflow: hidden;
}

.playing-icon {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    color: #22a84a;
}

.note-icon {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    color: #888;
}

.music-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.music-actions {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
}

.btn-icon {
    padding: 0.4em;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    width: 30px;
    height: 30px;
}

.btn-edit {
    color: #396cd8;
}

.btn-edit:hover {
    border-color: #396cd8;
    background-color: rgba(57, 108, 216, 0.1);
}

.btn-delete {
    color: #d84646;
}

.btn-delete:hover {
    border-color: #d84646;
    background-color: rgba(216, 70, 70, 0.1);
}
</style>
