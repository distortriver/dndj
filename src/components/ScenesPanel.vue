<script setup lang="ts">
import { ref, provide, nextTick } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import type { LinkButton, SceneGroup } from '../types';
import { generateId } from '../composables/useStore';
import { injectEditMode } from '../composables/useEditMode';
import SceneGroupNode from './SceneGroupNode.vue';
import ButtonFormModal from './ButtonFormModal.vue';
import ConfirmDialog from './ConfirmDialog.vue';

const { editMode } = injectEditMode();

const props = defineProps<{
  buttons: LinkButton[];
  sceneGroups: SceneGroup[];
}>();

const emit = defineEmits<{
  launch: [button: LinkButton];
  'save-buttons': [buttons: LinkButton[]];
  'save-groups': [groups: SceneGroup[]];
}>();

// ── Tree helpers (root-level operations) ─────────────────────
function cloneTree(groups: SceneGroup[]): SceneGroup[] {
  return groups.map((g) => ({ ...g, buttonIds: [...g.buttonIds], children: cloneTree(g.children) }));
}

function removeGroupFromTree(id: string, nodes: SceneGroup[]): [SceneGroup[], SceneGroup | null] {
  let removed: SceneGroup | null = null;
  const result = nodes
    .filter((n) => { if (n.id === id) { removed = n; return false; } return true; })
    .map((n) => {
      if (removed) return n;
      const [newChildren, r] = removeGroupFromTree(id, n.children);
      if (r) { removed = r; return { ...n, children: newChildren }; }
      return n;
    });
  return [result, removed];
}

function insertGroupIntoTree(
  node: SceneGroup,
  parentId: string | null,
  atIndex: number,
  nodes: SceneGroup[],
): SceneGroup[] {
  if (parentId === null) {
    const copy = [...nodes];
    copy.splice(Math.min(atIndex, copy.length), 0, node);
    return copy;
  }
  return nodes.map((n) => {
    if (n.id === parentId) {
      const copy = [...n.children];
      copy.splice(Math.min(atIndex, copy.length), 0, node);
      return { ...n, children: copy, collapsed: false };
    }
    return { ...n, children: insertGroupIntoTree(node, parentId, atIndex, n.children) };
  });
}

function removeButtonFromTree(btnId: string, nodes: SceneGroup[]): SceneGroup[] {
  return nodes.map((n) => ({
    ...n,
    buttonIds: n.buttonIds.filter((id) => id !== btnId),
    children: removeButtonFromTree(btnId, n.children),
  }));
}

function insertButtonIntoTree(
  btnId: string,
  parentId: string,
  atIndex: number,
  nodes: SceneGroup[],
): SceneGroup[] {
  return nodes.map((n) => {
    if (n.id === parentId) {
      const ids = n.buttonIds.filter((id) => id !== btnId);
      ids.splice(Math.min(atIndex, ids.length), 0, btnId);
      return { ...n, buttonIds: ids, collapsed: false };
    }
    return { ...n, children: insertButtonIntoTree(btnId, parentId, atIndex, n.children) };
  });
}

/** Collect ALL button IDs in a subtree (for deletion) */
function collectButtonIds(group: SceneGroup): string[] {
  return [
    ...group.buttonIds,
    ...group.children.flatMap(collectButtonIds),
  ];
}

// ── Shared drag state (provided to SceneGroupNode children) ──
interface DragState {
  kind: 'button' | 'group';
  id: string;
  fromParentId: string | null;
}

interface DropTarget {
  parentId: string | null;
  index: number;
  onGroupId?: string;
}

const drag = ref<DragState | null>(null);
const dropTarget = ref<DropTarget | null>(null);

provide('drag', drag);
provide('dropTarget', dropTarget);

// ── Root-level group drag-and-drop ────────────────────────────
function onListDragOver(e: DragEvent) {
  if (!drag.value) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';

  // If a group is being dragged, compute which root-level slot the pointer is over
  if (drag.value.kind === 'group') {
    const list = e.currentTarget as HTMLElement;
    const children = Array.from(list.querySelectorAll(':scope > .scene-group-root-wrapper, :scope > .scene-group'));
    let insertIdx = props.sceneGroups.length;
    for (let i = 0; i < children.length; i++) {
      const rect = children[i].getBoundingClientRect();
      if (e.clientY < rect.top + rect.height / 2) { insertIdx = i; break; }
    }
    dropTarget.value = { parentId: null, index: insertIdx };
  }
}

function onListDragLeave(e: DragEvent) {
  const related = e.relatedTarget as Node | null;
  const list = e.currentTarget as HTMLElement;
  if (!related || !list.contains(related)) {
    dropTarget.value = null;
  }
}

function onRootDrop(e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  if (!drag.value || !dropTarget.value) {
    drag.value = null; dropTarget.value = null; return;
  }

  const { kind, id } = drag.value;
  const { parentId, index } = dropTarget.value;
  let groups = cloneTree(props.sceneGroups);

  if (kind === 'group') {
    const [t1, removed] = removeGroupFromTree(id, groups);
    if (removed) groups = insertGroupIntoTree(removed, parentId, index, t1);
  } else {
    // Button dropped at root level — no-op (buttons must be inside groups)
    drag.value = null; dropTarget.value = null; return;
  }

  emit('save-groups', groups);
  drag.value = null;
  dropTarget.value = null;
}

function showRootDropBefore(idx: number) {
  return dropTarget.value?.parentId === null && dropTarget.value.index === idx;
}

function showRootDropAfter(total: number) {
  return dropTarget.value?.parentId === null && dropTarget.value.index === total;
}

// ── Forwarded save-groups from child nodes ────────────────────
function onSaveGroups(groups: SceneGroup[]) {
  emit('save-groups', groups);
}

// ── Form modal ────────────────────────────────────────────────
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
      // Insert into the target group (works at any nesting depth)
      let updatedGroups = cloneTree(props.sceneGroups);
      updatedGroups = insertButtonIntoTree(savedId, targetGroupId.value, 99999, updatedGroups);
      emit('save-groups', updatedGroups);
    }
  }

  formVisible.value = false;
  editingButton.value = null;
  targetGroupId.value = null;
}

// ── Delete scene confirm ──────────────────────────────────────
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
    emit('save-groups', removeButtonFromTree(id, cloneTree(props.sceneGroups)));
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

// ── Delete group confirm ──────────────────────────────────────
const confirmGroupVisible = ref(false);
const pendingDeleteGroup = ref<SceneGroup | null>(null);

function requestDeleteGroup(g: SceneGroup) {
  pendingDeleteGroup.value = g;
  confirmGroupVisible.value = true;
}

async function confirmDeleteGroup() {
  const group = pendingDeleteGroup.value;
  if (group) {
    const idsToRemove = new Set(collectButtonIds(group));
    for (const btn of props.buttons.filter((b) => idsToRemove.has(b.id))) {
      if (btn.imageMode && btn.imagePath) {
        invoke('delete_scene_image', { path: btn.imagePath }).catch(() => {});
      }
    }
    emit('save-buttons', props.buttons.filter((b) => !idsToRemove.has(b.id)));
    const [newGroups] = removeGroupFromTree(group.id, cloneTree(props.sceneGroups));
    emit('save-groups', newGroups);
  }
  confirmGroupVisible.value = false;
  pendingDeleteGroup.value = null;
}

function cancelDeleteGroup() {
  confirmGroupVisible.value = false;
  pendingDeleteGroup.value = null;
}

const pendingDeleteGroupLabel = () => pendingDeleteGroup.value?.name ?? '';

// ── New root group ────────────────────────────────────────────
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
      children: [],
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
</script>

<template>
  <div class="column column--scenes">
    <div class="column-header">
      <span class="column-title">Scenes</span>
      <div class="header-actions">
        <button v-if="editMode" class="btn-add btn-add--group" title="New root group" @click="startAddGroup">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            <line x1="12" y1="11" x2="12" y2="17"/>
            <line x1="9" y1="14" x2="15" y2="14"/>
          </svg>
        </button>
      </div>
    </div>

    <div
      class="btn-list"
      :class="{ 'is-dragging': drag }"
      @dragleave="onListDragLeave"
      @dragover="editMode && onListDragOver($event)"
      @drop="onRootDrop($event)"
    >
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

      <!-- ── Root-level group list ───────────────────────── -->
      <template v-for="(group, idx) in sceneGroups" :key="group.id">
        <!-- Drop indicator before each root group -->
        <div
          v-if="showRootDropBefore(idx)"
          class="drop-indicator"
        />

        <SceneGroupNode
          :group="group"
          :depth="0"
          :buttons="buttons"
          :roots="sceneGroups"
          @save-groups="onSaveGroups"
          @launch="emit('launch', $event)"
          @open-edit="openEdit"
          @request-delete-button="requestDelete"
          @open-create="openCreate"
          @request-delete-group="requestDeleteGroup"
        />
      </template>

      <!-- Drop indicator after last root group -->
      <div
        v-if="showRootDropAfter(sceneGroups.length)"
        class="drop-indicator"
      />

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
.btn-confirm { color: #2eaa5a; }
.btn-confirm:hover { background: rgba(46,170,90,0.12); border-color: transparent; }

/* ── Drop indicator ── */
.drop-indicator {
  height: 2px;
  background: #396cd8;
  border-radius: 2px;
  margin: 1px 4px;
  box-shadow: 0 0 0 1px rgba(57,108,216,0.25);
  pointer-events: none;
}

.empty-state {
  color: #999;
  font-size: 0.9em;
  text-align: center;
  padding: 32px 0;
}

/* During a drag, disable pointer events on card content so that
   dragover/drop always reach the .scene-row element. */
.btn-list.is-dragging :deep(.btn-card-wrap) {
  pointer-events: none;
}

@media (prefers-color-scheme: dark) {
  .column--scenes { border-right-color: rgba(255,255,255,0.08); }
}
</style>
