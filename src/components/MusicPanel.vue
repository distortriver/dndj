<script setup lang="ts">
import type { MusicButton } from '../types';
import MusicCard from './MusicCard.vue';

const props = defineProps<{
  musicButtons: MusicButton[];
  playingMusicId: string | null;
}>();

const emit = defineEmits<{
  openCreate: [];
  play: [button: MusicButton];
  edit: [button: MusicButton];
  requestDelete: [button: MusicButton];
}>();
</script>

<template>
  <div class="column column--music">
    <div class="column-header">
      <span class="column-title">Music</span>
      <button class="btn-add-small" title="New track" @click="emit('openCreate')">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>
    </div>
    <div class="btn-list">
      <MusicCard
        v-for="m in musicButtons"
        :key="m.id"
        :button="m"
        :is-playing="playingMusicId === m.id"
        @play="emit('play', $event)"
        @edit="emit('edit', $event)"
        @delete="emit('requestDelete', $event)"
      />
      <div v-if="!musicButtons.length" class="empty-state">
        No tracks yet. Press <strong>+</strong> to add one.
      </div>
    </div>
  </div>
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
