<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import type { LinkButton, SceneGroup } from '../types';
import { generateId } from '../composables/useStore';
import ButtonCard from './ButtonCard.vue';
import ButtonFormModal from './ButtonFormModal.vue';
import ConfirmDialog from './ConfirmDialog.vue';

const props = defineProps<{
  buttons: LinkButton[];
  sceneGroups: SceneGroup[];
}>();

const emit = defineEmits<{
  launch: [button: LinkButton];
  'save-buttons': [buttons: LinkButton[]];
  'save-groups': [groups: SceneGroup[]];
}>();

// ── Helpers ───────────────────────────────────────────────
function buttonById(id: string): LinkButton | undefined {
  return props.buttons.find((b) => b.id === id);
}

// ── Form modal ────────────────────────────────────────────
const formVisible = ref(false);
const editingButton = ref<LinkButton | null>(null);
const targetGroupId = ref<string | null>(null);

function openCreate(groupId?: string) {
  editingButton.value = null;
  targetGroupId.value = groupId ?? null;
  formVisible.value = true;
}

function openEdit(btn: LinkButton) {
  editingButton.value = btn;
  formVisible.value = true;
}

async function handleSave(data: Omit<LinkButton, 'id'>) {
  const currentBtns = [...props.buttons];
  let savedId: string;

  if (editingButton.value) {
    const prev = editingButton.value;
    if (prev.imageMode && prev.imagePath) {
      const imageChanged = data.imagePath !== prev.imagePath;
      const modeOff = !data.imageMode;
      if (imageChanged || modeOff) {
        invoke('delete_scene_image', { path: prev.imagePath }).catch(() => {});
      }
    }
    const idx = currentBtns.findIndex((b) => b.id === prev.id);
    if (idx !== -1) currentBtns[idx] = { ...data, id: prev.id };
    savedId = prev.id;
    emit('save-buttons', currentBtns);
  } else {
    savedId = generateId();
    currentBtns.push({ ...data, id: savedId });
    emit('save-buttons', currentBtns);

    if (targetGroupId.value) {
      const groups = props.sceneGroups.map((g) =>
        g.id === targetGroupId.value
          ? { ...g, buttonIds: [...g.buttonIds, savedId] }
          : g,
      );
      emit('save-groups', groups);
    }
  }

  formVisible.value = false;
  editingButton.value = null;
  targetGroupId.value = null;
}

// ── Delete scene confirm ───────────────────────────────────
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
    const id = pendingDeleteId.value;
    emit('save-buttons', props.buttons.filter((b) => b.id !== id));
    const groups = props.sceneGroups.map((g) => ({
      ...g,
      buttonIds: g.buttonIds.filter((bid) => bid !== id),
    }));
    emit('save-groups', groups);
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

// ── Delete group confirm ───────────────────────────────────
const confirmGroupVisible = ref(false);
const pendingDeleteGroupId = ref<string | null>(null);

function requestDeleteGroup(g: SceneGroup) {
  pendingDeleteGroupId.value = g.id;
  confirmGroupVisible.value = true;
}

async function confirmDeleteGroup() {
  if (pendingDeleteGroupId.value) {
    const group = props.sceneGroups.find((g) => g.id === pendingDeleteGroupId.value);
    if (group) {
      const idsToRemove = new Set(group.buttonIds);
      for (const btn of props.buttons.filter((b) => idsToRemove.has(b.id))) {
        if (btn.imageMode && btn.imagePath) {
          invoke('delete_scene_image', { path: btn.imagePath }).catch(() => {});
        }
      }
      emit('save-buttons', props.buttons.filter((b) => !idsToRemove.has(b.id)));
    }
    emit('save-groups', props.sceneGroups.filter((g) => g.id !== pendingDeleteGroupId.value));
  }
  confirmGroupVisible.value = false;
  pendingDeleteGroupId.value = null;
}

function cancelDeleteGroup() {
  confirmGroupVisible.value = false;
  pendingDeleteGroupId.value = null;
}

const pendingDeleteGroupLabel = () =>
  props.sceneGroups.find((g) => g.id === pendingDeleteGroupId.value)?.name ?? '';

// ── Group collapse toggle ─────────────────────────────────
function toggleCollapse(groupId: string) {
  emit('save-groups', props.sceneGroups.map((g) =>
    g.id === groupId ? { ...g, collapsed: !g.collapsed } : g,
  ));
}

// ── Inline group rename ───────────────────────────────────
const renamingGroupId = ref<string | null>(null);
const renameValue = ref('');

function startRename(g: SceneGroup) {
  renamingGroupId.value = g.id;
  renameValue.value = g.name;
}

function commitRename(groupId: string) {
  const trimmed = renameValue.value.trim();
  if (trimmed) {
    emit('save-groups', props.sceneGroups.map((g) =>
      g.id === groupId ? { ...g, name: trimmed } : g,
    ));
  }
  renamingGroupId.value = null;
}

function abortRename() {
  renamingGroupId.value = null;
}

// ── New group (inline input — prompt() is blocked in Tauri) ──
const addingGroup = ref(false);
const newGroupName = ref('');
const newGroupInputRef = ref<HTMLInputElement | null>(null);

async function startAddGroup() {
  addingGroup.value = true;
  newGroupName.value = '';
  await nextTick();
  newGroupInputRef.value?.focus();
}

function commitAddGroup() {
  const name = newGroupName.value.trim();
  if (name) {
    const newGroup: SceneGroup = {
      id: generateId(),
      name,
      collapsed: false,
      buttonIds: [],
    };
    emit('save-groups', [...props.sceneGroups, newGroup]);
  }
  addingGroup.value = false;
  newGroupName.value = '';
}

function cancelAddGroup() {
  addingGroup.value = false;
  newGroupName.value = '';
}

// ── Drag-and-drop ─────────────────────────────────────────
// dragAllowed gates dragging to the handle only.
// Set on handle mousedown, cleared on dragstart (or mouseup if no drag).
interface DragState {
  buttonId: string;
  fromGroupId: string;
}

const drag = ref<DragState | null>(null);
const dropTarget = ref<{ groupId: string; index: number } | null>(null);

// We enable draggable on the row directly via the DOM in onHandleMouseDown,
// and remove it on mouseup/dragend. This is the only reliable way in
// WebKit/Tauri to restrict dragging to the handle without calling
// preventDefault() in dragstart (which cancels the drag in WebKit).
function onHandleMouseDown(e: MouseEvent) {
  const row = (e.currentTarget as HTMLElement).closest('.scene-row') as HTMLElement | null;
  if (!row) return;
  row.setAttribute('draggable', 'true');
  window.addEventListener('mouseup', () => {
    row.setAttribute('draggable', 'false');
  }, { once: true });
}

function onDragStart(e: DragEvent, btn: LinkButton, fromGroupId: string) {
  drag.value = { buttonId: btn.id, fromGroupId };
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', btn.id);
}

function onDragEnd(e: DragEvent) {
  (e.currentTarget as HTMLElement).setAttribute('draggable', 'false');
  drag.value = null;
  dropTarget.value = null;
}

function onRowDragOver(e: DragEvent, groupId: string, idx: number) {
  if (!drag.value) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
  // currentTarget is always the scene-row div (where the listener is bound),
  // regardless of which child element the pointer is over.
  const el = e.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const insertIdx = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
  dropTarget.value = { groupId, index: insertIdx };
}

function onZoneDragOver(e: DragEvent, groupId: string, atIndex: number) {
  if (!drag.value) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
  dropTarget.value = { groupId, index: atIndex };
}

function onListDragLeave(e: DragEvent) {
  const related = e.relatedTarget as Node | null;
  const list = e.currentTarget as HTMLElement;
  if (!related || !list.contains(related)) {
    dropTarget.value = null;
  }
}

function onDrop(e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  if (!drag.value || !dropTarget.value) {
    drag.value = null;
    dropTarget.value = null;
    return;
  }

  const { buttonId, fromGroupId } = drag.value;
  const { groupId: toGroupId, index: atIndex } = dropTarget.value;

  let groups = props.sceneGroups.map((g) => ({ ...g, buttonIds: [...g.buttonIds] }));

  // Remove from source group
  const src = groups.find((g) => g.id === fromGroupId);
  if (src) src.buttonIds = src.buttonIds.filter((id) => id !== buttonId);

  // Drop into destination group
  const dst = groups.find((g) => g.id === toGroupId);
  if (dst) {
    dst.buttonIds = dst.buttonIds.filter((id) => id !== buttonId);
    const clampedIdx = Math.min(atIndex, dst.buttonIds.length);
    dst.buttonIds.splice(clampedIdx, 0, buttonId);
    if (dst.collapsed) {
      groups = groups.map((g) => g.id === toGroupId ? { ...g, collapsed: false } : g);
    }
  }
  emit('save-groups', groups);

  drag.value = null;
  dropTarget.value = null;
}

function showDropBefore(groupId: string, idx: number) {
  return dropTarget.value?.groupId === groupId && dropTarget.value.index === idx;
}

function showDropAfter(groupId: string, totalCount: number) {
  return dropTarget.value?.groupId === groupId && dropTarget.value.index === totalCount;
}
</script>

<template>
  <div class="column column--scenes">
    <div class="column-header">
      <span class="column-title">Scenes</span>
      <div class="header-actions">
        <button class="btn-add btn-add--group" title="New group" @click="startAddGroup">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            <line x1="12" y1="11" x2="12" y2="17"/>
            <line x1="9" y1="14" x2="15" y2="14"/>
          </svg>
        </button>
      </div>
    </div>

    <div class="btn-list" :class="{ 'is-dragging': drag }" @dragleave="onListDragLeave" @dragover.prevent @drop="onDrop($event)">

      <!-- ── Inline new-group input ──────────────────────── -->
      <div v-if="addingGroup" class="new-group-row">
        <input
          ref="newGroupInputRef"
          class="new-group-input"
          v-model="newGroupName"
          placeholder="Group name…"
          @keydown.enter="commitAddGroup"
          @keydown.escape="cancelAddGroup"
          @blur="cancelAddGroup"
        />
        <button class="btn-icon-sm btn-confirm" title="Create" @mousedown.prevent="commitAddGroup">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </button>
        <button class="btn-icon-sm btn-icon-sm--danger btn-cancel" title="Cancel" @mousedown.prevent="cancelAddGroup">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <!-- ── Groups ──────────────────────────────────────── -->
      <div
        v-for="group in sceneGroups"
        :key="group.id"
        class="scene-group"
        @dragover.prevent
        @drop="onDrop($event)"
      >
        <!-- Group header -->
        <div class="group-header">
          <button class="collapse-btn" :class="{ collapsed: group.collapsed }" @click="toggleCollapse(group.id)">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>

          <input
            v-if="renamingGroupId === group.id"
            class="group-name-input"
            v-model="renameValue"
            @keydown.enter="commitRename(group.id)"
            @keydown.escape="abortRename"
            @blur="commitRename(group.id)"
            autofocus
          />
          <span
            v-else
            class="group-name"
            @dblclick="startRename(group)"
            title="Double-click to rename"
          >{{ group.name }}</span>

          <span class="group-count">({{ group.buttonIds.length }})</span>

          <div class="group-actions">
            <button class="btn-icon-sm" title="Add scene to group" @click="openCreate(group.id)">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
            <button class="btn-icon-sm btn-icon-sm--danger" title="Delete group" @click="requestDeleteGroup(group)">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                <path d="M10 11v6"/><path d="M14 11v6"/>
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </button>
          </div>
        </div>

        <!-- Scene rows -->
        <template v-if="!group.collapsed">
          <template v-for="(btnId, idx) in group.buttonIds" :key="btnId">
            <div v-if="showDropBefore(group.id, idx)" class="drop-indicator" />
            <div
              v-if="buttonById(btnId)"
              class="scene-row group-scene"
              draggable="false"
              @dragstart="onDragStart($event, buttonById(btnId)!, group.id)"
              @dragend="onDragEnd($event)"
              @dragover="onRowDragOver($event, group.id, idx)"
              @drop="onDrop($event)"
            >
              <!-- Drag handle (only this triggers drag via mousedown flag) -->
              <span
                class="drag-handle"
                draggable="false"
                @mousedown="onHandleMouseDown($event)"
                title="Drag to reorder"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/>
                  <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>
                  <circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/>
                </svg>
              </span>
              <div class="btn-card-wrap">
                <ButtonCard
                  :button="buttonById(btnId)!"
                  @launch="emit('launch', $event)"
                  @edit="openEdit"
                  @delete="requestDelete"
                />
              </div>
            </div>
          </template>
          <div v-if="showDropAfter(group.id, group.buttonIds.length)" class="drop-indicator" />

          <div
            v-if="group.buttonIds.length === 0"
            class="group-empty"
            @dragover="onZoneDragOver($event, group.id, 0)"
            @drop="onDrop($event)"
          >
            Drop here or press <strong>+</strong>
          </div>
        </template>

        <!-- Collapsed drop bar -->
        <div
          v-if="group.collapsed"
          class="collapsed-drop-bar"
          :class="{ 'collapsed-drop-bar--active': dropTarget?.groupId === group.id }"
          @dragover="onZoneDragOver($event, group.id, group.buttonIds.length)"
          @drop="onDrop($event)"
        />
      </div>

      <div v-if="sceneGroups.length === 0" class="empty-state">
        No scenes yet. Press <strong>+ group</strong> to create a group.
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

  <ConfirmDialog
    :visible="confirmGroupVisible"
    title="Delete group?"
    :message="`'${pendingDeleteGroupLabel()}' and all its scenes will be permanently removed.`"
    confirm-label="Delete"
    :danger="true"
    @confirm="confirmDeleteGroup"
    @cancel="cancelDeleteGroup"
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

.header-actions {
  display: flex;
  gap: 6px;
  align-items: center;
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

.btn-add:hover { background: #2a55b8; border-color: #2a55b8; }

.btn-add--group {
  background: #5a5a7a;
  border-color: #5a5a7a;
}

.btn-add--group:hover { background: #444460; border-color: #444460; }

.btn-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  overflow-y: auto;
  flex: 1;
}

/* ── New group inline input ── */
.new-group-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 2px;
}

.new-group-input {
  flex: 1;
  font-size: 0.82em;
  font-weight: 600;
  padding: 3px 6px;
  height: 26px;
  border-radius: 5px;
  border: 1px solid #396cd8;
  box-shadow: none;
  outline: none;
}

.btn-confirm { color: #2eaa5a; }
.btn-confirm:hover { background: rgba(46,170,90,0.12); border-color: transparent; }
.btn-cancel { }

/* ── Group ── */
.scene-group {
  display: flex;
  flex-direction: column;
  margin-bottom: 6px;
  gap: 8px;
}

.group-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 2px;
  border-radius: 6px;
  user-select: none;
}

.collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  color: #888;
  flex-shrink: 0;
}

.collapse-btn:hover { color: #444; border-color: transparent; background: rgba(0,0,0,0.06); }

.collapse-btn.collapsed svg { transform: rotate(-90deg); }
.collapse-btn svg { transition: transform 0.15s; }

.group-name {
  font-size: 0.82em;
  font-weight: 600;
  color: #555;
  flex: 1;
  cursor: default;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-name-input {
  flex: 1;
  font-size: 0.82em;
  font-weight: 600;
  padding: 1px 4px;
  height: 22px;
  border-radius: 4px;
  border: 1px solid #396cd8;
  box-shadow: none;
  outline: none;
}

.group-count { font-size: 0.75em; color: #aaa; flex-shrink: 0; }

.group-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s;
}

.group-header:hover .group-actions { opacity: 1; }

.btn-icon-sm {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  color: #396cd8;
}

.btn-icon-sm:hover { background: rgba(57, 108, 216, 0.12); border-color: transparent; }
.btn-icon-sm--danger { color: #d84646; }
.btn-icon-sm--danger:hover { background: rgba(216, 70, 70, 0.12); border-color: transparent; }

/* ── Scene row ── */
.scene-row {
  display: flex;
  align-items: center;
}

.group-scene {
  padding-left: 4px;
}

.drag-handle {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 28px;
  cursor: grab;
  color: #ccc;
  border-radius: 3px;
  transition: color 0.12s;
  margin-right: 2px;
}

.drag-handle:hover { color: #888; }
.scene-row:active .drag-handle { cursor: grabbing; }

.btn-card-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
}

/* During a drag, disable pointer events on card content so that
   dragover/drop always reach the .scene-row element. */
.btn-list.is-dragging .btn-card-wrap {
  pointer-events: none;
}

.group-empty {
  padding: 8px 18px;
  font-size: 0.82em;
  color: #bbb;
  border: 1px dashed #ddd;
  border-radius: 6px;
  text-align: center;
  margin: 2px 0;
}

/* ── Drop indicator ── */
.drop-indicator {
  height: 2px;
  background: #396cd8;
  border-radius: 2px;
  margin: 1px 4px;
  box-shadow: 0 0 0 1px rgba(57,108,216,0.25);
  pointer-events: none;
}

/* ── Collapsed drop bar ── */
.collapsed-drop-bar {
  height: 4px;
  border-radius: 2px;
  margin: 2px 4px 0;
}

.collapsed-drop-bar--active {
  background: #396cd8;
  box-shadow: 0 0 0 1px rgba(57,108,216,0.3);
}

.empty-state {
  color: #999;
  font-size: 0.9em;
  text-align: center;
  padding: 32px 0;
}

@media (prefers-color-scheme: dark) {
  .column--scenes { border-right-color: rgba(255,255,255,0.08); }
  .group-name { color: #bbb; }
  .group-empty { border-color: #444; color: #666; }
  .collapse-btn:hover { background: rgba(255,255,255,0.08); color: #ddd; }
  .btn-icon-sm:hover { background: rgba(57, 108, 216, 0.2); }
  .btn-icon-sm--danger:hover { background: rgba(216, 70, 70, 0.2); }
}
</style>
