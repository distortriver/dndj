<script setup lang="ts">
import { ref } from "vue";
import type { MusicButton } from "../types";
import { generateId } from "../composables/useStore";
import { injectMusicPlayer } from "../composables/useMusicPlayer";
import { injectEditMode } from "../composables/useEditMode";
import MusicCard from "./MusicCard.vue";
import MusicFormModal from "./MusicFormModal.vue";
import ConfirmDialog from "./ConfirmDialog.vue";

const { editMode } = injectEditMode();

const props = defineProps<{
    musicButtons: MusicButton[];
}>();

const emit = defineEmits<{
    save: [buttons: MusicButton[]];
}>();

const { playingMusicId, play, stop } = injectMusicPlayer();

// ── Form modal ────────────────────────────────────────────
const formVisible = ref(false);
const editingMusic = ref<MusicButton | null>(null);

function openCreate() {
    editingMusic.value = null;
    formVisible.value = true;
}

function openEdit(btn: MusicButton) {
    editingMusic.value = btn;
    formVisible.value = true;
}

function handleSave(data: Omit<MusicButton, "id">) {
    const current = [...props.musicButtons];
    if (editingMusic.value) {
        const idx = current.findIndex((b) => b.id === editingMusic.value!.id);
        if (idx !== -1) current[idx] = { ...data, id: editingMusic.value.id };
    } else {
        current.push({ ...data, id: generateId() });
    }
    emit("save", current);
    formVisible.value = false;
}

// ── Delete confirm ────────────────────────────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: MusicButton) {
    pendingDeleteId.value = btn.id;
    confirmVisible.value = true;
}

function confirmDelete() {
    if (pendingDeleteId.value) {
        if (playingMusicId.value === pendingDeleteId.value) {
            stop();
        }
        emit(
            "save",
            props.musicButtons.filter((b) => b.id !== pendingDeleteId.value)
        );
    }
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

function cancelDelete() {
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
    props.musicButtons.find((b) => b.id === pendingDeleteId.value)?.label ?? "";
</script>

<template>
    <div class="column column--music">
        <div class="column-header">
            <span class="column-title">Music</span>
            <button v-if="editMode" class="btn-add-small" title="New track" @click="openCreate">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
            </button>
        </div>
        <div class="btn-list">
            <MusicCard
                v-for="m in musicButtons"
                :key="m.id"
                :button="m"
                :is-playing="playingMusicId === m.id"
                :edit-mode="editMode"
                @play="play($event)"
                @edit="openEdit"
                @delete="requestDelete"
            />
            <div v-if="!musicButtons.length" class="empty-state">
                No tracks yet. Press <strong>+</strong> to add one.
            </div>
        </div>
    </div>

    <MusicFormModal
        :visible="formVisible"
        :initial="editingMusic"
        @save="handleSave"
        @close="formVisible = false"
    />

    <ConfirmDialog
        :visible="confirmVisible"
        title="Delete track?"
        :message="`'${pendingDeleteLabel()}' will be permanently removed.`"
        confirm-label="Delete"
        :danger="true"
        @confirm="confirmDelete"
        @cancel="cancelDelete"
    />
</template>

<style scoped>
.column--music {
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.column-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 18px 6px;
    gap: 8px;
}

.column-title {
    font-size: 0.78em;
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: #999;
}

.btn-add-small {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    width: 26px;
    height: 26px;
    border-radius: 6px;
    background: #396cd8;
    color: #fff;
    border-color: #396cd8;
}

.btn-add-small:hover {
    background: #2a55b8;
    border-color: #2a55b8;
}

.btn-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px;
    overflow-y: auto;
    flex: 1;
}

.empty-state {
    color: #999;
    font-size: 0.9em;
    text-align: center;
    padding: 32px 0;
}
</style>
