<script setup lang="ts">
import type { LinkButton } from '../types';
import ButtonCard from './ButtonCard.vue';

const props = defineProps<{
  buttons: LinkButton[];
}>();

const emit = defineEmits<{
  openCreate: [];
  launch: [button: LinkButton];
  edit: [button: LinkButton];
  requestDelete: [button: LinkButton];
}>();
</script>

<template>
  <div class="column column--scenes">
    <div class="column-header">
      <span class="column-title">Scenes</span>
      <button class="btn-add" title="New scene" @click="emit('openCreate')">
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
        @edit="emit('edit', $event)"
        @delete="emit('requestDelete', $event)"
      />
      <div v-if="!buttons.length" class="empty-state">
        No scenes yet. Press <strong>+</strong> to create one.
      </div>
    </div>
  </div>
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
