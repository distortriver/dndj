<script setup lang="ts">
import { ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import type { LinkButton } from '../types';
import { generateId } from '../composables/useStore';
import ButtonCard from './ButtonCard.vue';
import ButtonFormModal from './ButtonFormModal.vue';
import ConfirmDialog from './ConfirmDialog.vue';

const props = defineProps<{
  buttons: LinkButton[];
}>();

const emit = defineEmits<{
  launch: [button: LinkButton];
  save: [buttons: LinkButton[]];
}>();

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

async function handleSave(data: Omit<LinkButton, 'id'>) {
  const current = [...props.buttons];
  if (editingButton.value) {
    const prev = editingButton.value;
    if (prev.imageMode && prev.imagePath) {
      const imageChanged = data.imagePath !== prev.imagePath;
      const modeOff = !data.imageMode;
      if (imageChanged || modeOff) {
        invoke('delete_scene_image', { path: prev.imagePath }).catch(() => {});
      }
    }
    const idx = current.findIndex((b) => b.id === prev.id);
    if (idx !== -1) current[idx] = { ...data, id: prev.id };
  } else {
    current.push({ ...data, id: generateId() });
  }
  emit('save', current);
  formVisible.value = false;
}

// ── Delete confirm ────────────────────────────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(btn: LinkButton) {
  pendingDeleteId.value = btn.id;
  confirmVisible.value = true;
}

async function confirmDelete() {
  if (pendingDeleteId.value) {
    const btn = props.buttons.find((b) => b.id === pendingDeleteId.value);
    if (btn?.imageMode && btn.imagePath) {
      invoke('delete_scene_image', { path: btn.imagePath }).catch(() => {});
    }
    emit('save', props.buttons.filter((b) => b.id !== pendingDeleteId.value));
  }
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

function cancelDelete() {
  confirmVisible.value = false;
  pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
  props.buttons.find((b) => b.id === pendingDeleteId.value)?.label ?? '';
</script>

<template>
  <div class="column column--scenes">
    <div class="column-header">
      <span class="column-title">Scenes</span>
      <button class="btn-add" title="New scene" @click="openCreate">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>
    </div>
    <div class="btn-list">
      <ButtonCard
        v-for="btn in buttons"
        :key="btn.id"
        :button="btn"
        @launch="emit('launch', $event)"
        @edit="openEdit"
        @delete="requestDelete"
      />
      <div v-if="!buttons.length" class="empty-state">
        No scenes yet. Press <strong>+</strong> to create one.
      </div>
    </div>
  </div>

  <ButtonFormModal
    :visible="formVisible"
    :initial="editingButton"
    @save="handleSave"
    @close="formVisible = false"
  />

  <ConfirmDialog
    :visible="confirmVisible"
    title="Delete scene?"
    :message="`'${pendingDeleteLabel()}' will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDelete"
    @cancel="cancelDelete"
  />
</template>

<style scoped>
.column--scenes {
  border-right: 1px solid rgba(0,0,0,0.08);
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

.btn-add {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  width: 32px;
  height: 32px;
  border-radius: 8px;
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

@media (prefers-color-scheme: dark) {
  .column--scenes { border-right-color: rgba(255,255,255,0.08); }
}
</style>
