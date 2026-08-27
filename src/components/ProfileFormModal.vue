<script setup lang="ts">
import { ref, watch } from "vue";
import type { Profile } from "../types";

const props = defineProps<{
    visible: boolean;
    initial: Profile | null;
}>();

const emit = defineEmits<{
    save: [name: string];
    close: [];
}>();

const name = ref("");

watch(
    () => props.visible,
    (v) => {
        if (v) {
            name.value = props.initial?.name ?? "";
        }
    }
);

function onOverlayClick(e: MouseEvent) {
    if ((e.target as HTMLElement).classList.contains("modal-overlay")) {
        emit("close");
    }
}

function submit() {
    const trimmed = name.value.trim();
    if (!trimmed) return;
    emit("save", trimmed);
}
</script>

<template>
    <Teleport to="body">
        <div v-if="props.visible" class="modal-overlay" @click="onOverlayClick">
            <div class="modal-dialog" role="dialog" aria-modal="true">
                <h3 class="modal-title">{{ props.initial ? "Rename profile" : "New profile" }}</h3>
                <form @submit.prevent="submit">
                    <div class="field">
                        <label class="field-label" for="profile-name">Profile name</label>
                        <input
                            id="profile-name"
                            v-model="name"
                            class="field-input"
                            type="text"
                            placeholder="e.g. Forest encounter"
                            autocomplete="off"
                            autofocus
                        />
                    </div>
                    <div class="modal-actions">
                        <button type="button" class="btn-secondary" @click="emit('close')">
                            Cancel
                        </button>
                        <button type="submit" class="btn-primary" :disabled="!name.trim()">
                            {{ props.initial ? "Save" : "Create" }}
                        </button>
                    </div>
                </form>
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
    z-index: 1100;
}

.modal-dialog {
    background: #fff;
    border-radius: 12px;
    padding: 24px 28px;
    width: 360px;
    max-width: calc(100vw - 40px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.modal-title {
    margin: 0;
    font-size: 1.05em;
}

.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.field-label {
    font-size: 0.82em;
    font-weight: 600;
    color: #555;
}

.field-input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #ccc;
    border-radius: 8px;
    font-size: 0.95em;
}

.field-input:focus {
    border-color: #396cd8;
}

.modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 4px;
}

.btn-secondary {
    background: transparent;
    border-color: #ccc;
    color: #333;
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

@media (prefers-color-scheme: dark) {
    .modal-dialog {
        background: #1e1e1e;
        color: #f6f6f6;
    }

    .field-label {
        color: #aaa;
    }

    .field-input {
        background: #2a2a2a;
        border-color: #555;
        color: #f6f6f6;
    }

    .btn-secondary {
        color: #ccc;
        border-color: #555;
    }
}
</style>
