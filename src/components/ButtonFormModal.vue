<script setup lang="ts">
import { ref, watch } from 'vue';
import type { LinkButton, Monitor } from '../types';

const props = defineProps<{
  visible: boolean;
  monitors: Monitor[];
  initial?: LinkButton | null;
}>();

const emit = defineEmits<{
  save: [button: Omit<LinkButton, 'id'>];
  close: [];
}>();

const label = ref('');
const url = ref('');
const monitorIndex = ref(0);
const fullscreen = ref(true);

function reset() {
  if (props.initial) {
    label.value = props.initial.label;
    url.value = props.initial.url;
    monitorIndex.value = props.initial.monitorIndex;
    fullscreen.value = props.initial.fullscreen;
  } else {
    label.value = '';
    url.value = '';
    monitorIndex.value = 0;
    fullscreen.value = true;
  }
}

watch(() => props.visible, (v) => {
  if (v) reset();
});

function submit() {
  const trimmedUrl = url.value.trim();
  const trimmedLabel = label.value.trim();
  if (!trimmedUrl || !trimmedLabel) return;
  emit('save', {
    label: trimmedLabel,
    url: trimmedUrl,
    monitorIndex: monitorIndex.value,
    fullscreen: fullscreen.value,
  });
}

function onOverlayClick(e: MouseEvent) {
  if ((e.target as HTMLElement).classList.contains('modal-overlay')) {
    emit('close');
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="props.visible" class="modal-overlay" @click="onOverlayClick">
      <div class="modal" role="dialog" aria-modal="true">
        <h2 class="modal-title">{{ props.initial ? 'Edit Button' : 'New Button' }}</h2>

        <div class="form-group">
          <label for="btn-label">Label</label>
          <input
            id="btn-label"
            v-model="label"
            type="text"
            placeholder="My Site"
            autocomplete="off"
          />
        </div>

        <div class="form-group">
          <label for="btn-url">URL</label>
          <input
            id="btn-url"
            v-model="url"
            type="url"
            placeholder="https://example.com"
            autocomplete="off"
          />
        </div>

        <div class="form-group">
          <label>Monitor</label>
          <div class="monitor-pills">
            <button
              v-for="(monitor, idx) in props.monitors"
              :key="idx"
              type="button"
              class="pill"
              :class="{ active: monitorIndex === idx }"
              @click="monitorIndex = idx"
            >
              {{ monitor.name ?? `Monitor ${idx + 1}` }}
            </button>
            <span v-if="!props.monitors.length" class="no-monitors">No monitors detected</span>
          </div>
        </div>

        <div class="form-group form-group--row">
          <label for="btn-fullscreen">Fullscreen</label>
          <button
            id="btn-fullscreen"
            type="button"
            class="toggle"
            :class="{ 'toggle--on': fullscreen }"
            @click="fullscreen = !fullscreen"
            :aria-pressed="fullscreen"
          >
            {{ fullscreen ? 'On' : 'Off' }}
          </button>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-secondary" @click="emit('close')">Cancel</button>
          <button
            type="button"
            class="btn-primary"
            :disabled="!label.trim() || !url.trim()"
            @click="submit"
          >
            {{ props.initial ? 'Save' : 'Create' }}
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

.form-group--row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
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

.monitor-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pill {
  padding: 0.3em 0.8em;
  font-size: 0.82em;
  border-radius: 999px;
  border: 1px solid #ccc;
  box-shadow: none;
}

.pill.active {
  background: #396cd8;
  color: #fff;
  border-color: #396cd8;
}

.no-monitors {
  font-size: 0.82em;
  color: #999;
}

.toggle {
  padding: 0.3em 1em;
  font-size: 0.85em;
  border-radius: 999px;
  border: 1px solid #ccc;
  min-width: 56px;
  box-shadow: none;
}

.toggle--on {
  background: #396cd8;
  color: #fff;
  border-color: #396cd8;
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

  .pill {
    border-color: #555;
    color: #f6f6f6;
    background: #2a2a2a;
  }

  .btn-secondary {
    color: #ccc;
    border-color: #555;
  }
}
</style>
