<script setup lang="ts">
import { computed } from "vue";
import { injectActiveScenes } from "../composables/useActiveScenes";
import type { LinkButton } from "../types";

const props = defineProps<{
    button: LinkButton;
    editMode?: boolean;
}>();

const { activeMonitorOf } = injectActiveScenes();

/** Monitor index this scene is currently displayed on, or null when it isn't on screen. */
const activeMonitor = computed(() => activeMonitorOf(props.button.id));
const isActive = computed(() => activeMonitor.value !== null);

const emit = defineEmits<{
    launch: [button: LinkButton];
    edit: [button: LinkButton];
    delete: [button: LinkButton];
}>();
</script>

<template>
    <div class="btn-card">
        <button
            class="btn-launch"
            :class="{ 'btn-launch--active': isActive }"
            @click="emit('launch', props.button)"
        >
            <span v-if="props.button.imageMode" class="img-badge" title="Image scene">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                </svg>
            </span>
            {{ props.button.label }}
            <span
                v-if="isActive"
                class="active-display"
                :title="`Live on display ${(activeMonitor ?? 0) + 1}`"
            >
                Display {{ (activeMonitor ?? 0) + 1 }}
            </span>
        </button>
        <div v-if="props.editMode" class="btn-actions">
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
.btn-card {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-grow: 1;
}

.btn-launch {
    flex: 1;
    padding: 0.55em 1.1em;
    font-size: 0.95em;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    display: flex;
    align-items: center;
    gap: 5px;
}

.btn-launch--active {
    border-color: #2fa96b;
    background-color: rgba(47, 169, 107, 0.12);
}

.btn-launch--active:hover {
    border-color: #2fa96b;
}

.active-display {
    margin-left: auto;
    flex-shrink: 0;
    font-size: 0.7em;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #2fa96b;
    border: 1px solid rgba(47, 169, 107, 0.5);
    border-radius: 999px;
    padding: 0 0.5em;
}

.img-badge {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    color: #396cd8;
    opacity: 0.8;
}

.btn-actions {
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

@media (prefers-color-scheme: dark) {
    .btn-launch--active {
        border-color: #3ddc84;
        background-color: rgba(61, 220, 132, 0.14);
    }

    .btn-launch--active:hover {
        border-color: #3ddc84;
    }

    .active-display {
        color: #3ddc84;
        border-color: rgba(61, 220, 132, 0.45);
    }
}
</style>
