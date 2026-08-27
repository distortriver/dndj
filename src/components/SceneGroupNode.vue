<script setup lang="ts">
import { inject, ref, nextTick, defineAsyncComponent } from 'vue';
import type { LinkButton, SceneGroup } from '../types';
import { generateId } from '../composables/useStore';
import { injectEditMode } from '../composables/useEditMode';
import ButtonCard from './ButtonCard.vue';

// Lazy self-reference to support recursion
const SceneGroupNode = defineAsyncComponent(() => import('./SceneGroupNode.vue'));

const { editMode } = injectEditMode();

const props = defineProps<{
  group: SceneGroup;
  depth: number;
  buttons: LinkButton[];
  /** The full root sceneGroups array — used to compute & emit updates */
  roots: SceneGroup[];
}>();

const emit = defineEmits<{
  'save-groups': [groups: SceneGroup[]];
  launch: [button: LinkButton];
  'open-edit': [button: LinkButton];
  'request-delete-button': [button: LinkButton];
  'open-create': [groupId: string];
  'request-delete-group': [group: SceneGroup];
}>();

// ── Shared drag state (provided by ScenesPanel) ────────────
const drag = inject<ReturnType<typeof ref<DragState | null>>>('drag')!;
const dropTarget = inject<ReturnType<typeof ref<DropTarget | null>>>('dropTarget')!;

interface DragState {
  kind: 'button' | 'group';
  id: string;
  fromParentId: string | null; // null = root
}

interface DropTarget {
  parentId: string | null; // null = root
  index: number;
  // For group headers (collapse onto group)
  onGroupId?: string;
}

// ── Tree helpers ────────────────────────────────────────────
function buttonById(id: string): LinkButton | undefined {
  return props.buttons.find((b) => b.id === id);
}

function cloneTree(groups: SceneGroup[]): SceneGroup[] {
  return groups.map((g) => ({ ...g, buttonIds: [...g.buttonIds], children: cloneTree(g.children) }));
}

function findGroup(id: string, nodes: SceneGroup[]): SceneGroup | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findGroup(id, n.children);
    if (found) return found;
  }
  return undefined;
}

/** Remove a group by id from the tree; returns [newTree, removed] */
function removeGroup(id: string, nodes: SceneGroup[]): [SceneGroup[], SceneGroup | null] {
  let removed: SceneGroup | null = null;
  const result = nodes.filter((n) => {
    if (n.id === id) { removed = n; return false; }
    return true;
  }).map((n) => {
    if (removed) return n;
    const [newChildren, r] = removeGroup(id, n.children);
    if (r) { removed = r; return { ...n, children: newChildren }; }
    return n;
  });
  return [result, removed];
}

/** Insert a group node at parentId/index in the tree (parentId=null means root) */
function insertGroup(node: SceneGroup, parentId: string | null, atIndex: number, nodes: SceneGroup[]): SceneGroup[] {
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
    return { ...n, children: insertGroup(node, parentId, atIndex, n.children) };
  });
}

/** Remove a button id from every group in the tree */
function removeButton(btnId: string, nodes: SceneGroup[]): SceneGroup[] {
  return nodes.map((n) => ({
    ...n,
    buttonIds: n.buttonIds.filter((id) => id !== btnId),
    children: removeButton(btnId, n.children),
  }));
}

/** Insert a button at parentId/index */
function insertButton(btnId: string, parentId: string, atIndex: number, nodes: SceneGroup[]): SceneGroup[] {
  return nodes.map((n) => {
    if (n.id === parentId) {
      const ids = n.buttonIds.filter((id) => id !== btnId);
      ids.splice(Math.min(atIndex, ids.length), 0, btnId);
      return { ...n, buttonIds: ids, collapsed: false };
    }
    return { ...n, children: insertButton(btnId, parentId, atIndex, n.children) };
  });
}

// ── Collapse toggle ──────────────────────────────────────────
function toggleCollapse() {
  const groups = cloneTree(props.roots);
  const g = findGroup(props.group.id, groups);
  if (g) g.collapsed = !g.collapsed;
  emit('save-groups', groups);
}

// ── Inline rename ────────────────────────────────────────────
const renamingGroupId = ref<string | null>(null);
const renameValue = ref('');

function startRename() {
  renamingGroupId.value = props.group.id;
  renameValue.value = props.group.name;
}

function commitRename() {
  const trimmed = renameValue.value.trim();
  if (trimmed) {
    const groups = cloneTree(props.roots);
    const g = findGroup(props.group.id, groups);
    if (g) g.name = trimmed;
    emit('save-groups', groups);
  }
  renamingGroupId.value = null;
}

function abortRename() {
  renamingGroupId.value = null;
}

// ── Add sub-group ────────────────────────────────────────────
const addingSubGroup = ref(false);
const newSubGroupName = ref('');
const newSubGroupInputRef = ref<HTMLInputElement | null>(null);

async function startAddSubGroup() {
  addingSubGroup.value = true;
  newSubGroupName.value = '';
  await nextTick();
  newSubGroupInputRef.value?.focus();
}

function commitAddSubGroup() {
  const name = newSubGroupName.value.trim();
  if (name) {
    const newNode: SceneGroup = { id: generateId(), name, collapsed: false, buttonIds: [], children: [] };
    const groups = cloneTree(props.roots);
    const parent = findGroup(props.group.id, groups);
    if (parent) parent.children.push(newNode);
    emit('save-groups', groups);
  }
  addingSubGroup.value = false;
  newSubGroupName.value = '';
}

function cancelAddSubGroup() {
  addingSubGroup.value = false;
  newSubGroupName.value = '';
}

// ── Drag – button rows ────────────────────────────────────────
function onHandleMouseDown(e: MouseEvent) {
  const row = (e.currentTarget as HTMLElement).closest('.scene-row') as HTMLElement | null;
  if (!row) return;
  row.setAttribute('draggable', 'true');
  window.addEventListener('mouseup', () => row.setAttribute('draggable', 'false'), { once: true });
}

function onButtonDragStart(e: DragEvent, btn: LinkButton) {
  drag.value = { kind: 'button', id: btn.id, fromParentId: props.group.id };
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', btn.id);
}

function onButtonDragEnd(e: DragEvent) {
  (e.currentTarget as HTMLElement).setAttribute('draggable', 'false');
  drag.value = null;
  dropTarget.value = null;
}

function onRowDragOver(e: DragEvent, idx: number) {
  if (!drag.value || drag.value.kind !== 'button') return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer!.dropEffect = 'move';
  const el = e.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const insertIdx = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
  dropTarget.value = { parentId: props.group.id, index: insertIdx };
}

function onZoneDragOver(e: DragEvent, atIndex: number) {
  if (!drag.value || drag.value.kind !== 'button') return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer!.dropEffect = 'move';
  dropTarget.value = { parentId: props.group.id, index: atIndex };
}

// ── Drag – group headers ──────────────────────────────────────
function onGroupHandleMouseDown(e: MouseEvent) {
  const header = (e.currentTarget as HTMLElement).closest('.group-header') as HTMLElement | null;
  if (!header) return;
  header.setAttribute('draggable', 'true');
  window.addEventListener('mouseup', () => header.setAttribute('draggable', 'false'), { once: true });
}

function onGroupDragStart(e: DragEvent) {
  // parentId of THIS group inside the tree — we pass __root__ sentinel for root
  drag.value = { kind: 'group', id: props.group.id, fromParentId: null };
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', props.group.id);
  e.stopPropagation();
}

function onGroupDragEnd(e: DragEvent) {
  (e.currentTarget as HTMLElement).setAttribute('draggable', 'false');
  drag.value = null;
  dropTarget.value = null;
}

// ── Drop on this group ────────────────────────────────────────
function onDrop(e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  if (!drag.value || !dropTarget.value) {
    drag.value = null; dropTarget.value = null; return;
  }

  const { kind, id } = drag.value;
  const { parentId, index } = dropTarget.value;

  let groups = cloneTree(props.roots);

  if (kind === 'button') {
    groups = removeButton(id, groups);
    if (parentId !== null) groups = insertButton(id, parentId, index, groups);
    // parentId === null (root-level drop) is handled by ScenesPanel; shouldn't reach here
  } else {
    // group move
    const [t1, removed] = removeGroup(id, groups);
    if (removed) {
      groups = insertGroup(removed, parentId, index, t1);
    }
  }

  emit('save-groups', groups);
  drag.value = null;
  dropTarget.value = null;
}

function showDropBefore(idx: number) {
  return dropTarget.value?.parentId === props.group.id && dropTarget.value.index === idx;
}

function showDropAfter(total: number) {
  return dropTarget.value?.parentId === props.group.id && dropTarget.value.index === total;
}

// ── Container dragover: only handle button drags; let group drags bubble ─────
function onContainerDragOver(e: DragEvent) {
  if (!drag.value || drag.value.kind !== 'button') return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
}
// ── Group header dragover: signals a drop-inside-this-group target ────────
function onGroupHeaderDragOver(e: DragEvent) {
  if (!drag.value) return;
  // Don't allow a group to be dropped onto itself or its own descendants
  if (drag.value.kind === 'group' && isAncestorOrSelf(drag.value.id, props.group.id, props.roots)) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer!.dropEffect = 'move';
  // Signal "drop onto this group header" — ScenesPanel drop handler resolves position
  dropTarget.value = { parentId: props.group.id, index: props.group.buttonIds.length + props.group.children.length, onGroupId: props.group.id };
}

/** Returns true if candidateAncestorId is the same as targetId, or is an ancestor of it */
function isAncestorOrSelf(candidateId: string, targetId: string, nodes: SceneGroup[]): boolean {
  if (candidateId === targetId) return true;
  for (const n of nodes) {
    if (n.id === targetId) return false; // found target without going through candidate
    if (n.id === candidateId) {
      // candidate found — check if target lives inside it
      return containsGroup(targetId, n.children);
    }
    if (isAncestorOrSelf(candidateId, targetId, n.children)) return true;
  }
  return false;
}

function containsGroup(id: string, nodes: SceneGroup[]): boolean {
  for (const n of nodes) {
    if (n.id === id) return true;
    if (containsGroup(id, n.children)) return true;
  }
  return false;
}
</script>

<template>
  <div
    class="scene-group"
    :class="{ 'scene-group--nested': depth > 0 }"
    @dragover="onContainerDragOver($event)"
    @drop="onDrop($event)"
  >
    <!-- Group header -->
    <div
      class="group-header"
      draggable="false"
      @dragstart="editMode && onGroupDragStart($event)"
      @dragend="onGroupDragEnd($event)"
      @dragover="onGroupHeaderDragOver($event)"
      @drop="onDrop($event)"
    >
      <!-- Drag handle for reordering the group -->
      <span
        v-if="editMode"
        class="drag-handle drag-handle--group"
        draggable="false"
        @mousedown="onGroupHandleMouseDown($event)"
        title="Drag to reorder group"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/>
          <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>
          <circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/>
        </svg>
      </span>

      <button class="collapse-btn" :class="{ collapsed: group.collapsed }" @click="toggleCollapse">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      <input
        v-if="renamingGroupId === group.id"
        class="group-name-input"
        v-model="renameValue"
        @keydown.enter="commitRename"
        @keydown.escape="abortRename"
        @blur="commitRename"
        autofocus
      />
      <span
        v-else
        class="group-name"
        @dblclick="editMode && startRename()"
      >{{ group.name }}</span>

      <span class="group-count">({{ group.buttonIds.length }})</span>

      <div v-if="editMode" class="group-actions">
        <!-- Rename group -->
        <button class="btn-icon-sm" title="Rename group" @click="startRename">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        <!-- Add scene to this group -->
        <button class="btn-icon-sm" title="Add scene to group" @click="emit('open-create', group.id)">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </button>
        <!-- Add sub-group inside this group -->
        <button class="btn-icon-sm" title="Add sub-group" @click="startAddSubGroup">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            <line x1="12" y1="11" x2="12" y2="17"/>
            <line x1="9" y1="14" x2="15" y2="14"/>
          </svg>
        </button>
        <!-- Delete group -->
        <button class="btn-icon-sm btn-icon-sm--danger" title="Delete group" @click="$emit('request-delete-group', group)">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/>
            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Body (scenes + sub-groups) -->
    <template v-if="!group.collapsed">
      <div class="group-body" :style="{ paddingLeft: depth > 0 ? '12px' : '0' }">

        <!-- Inline new sub-group input -->
        <div v-if="addingSubGroup" class="new-group-row">
          <input
            ref="newSubGroupInputRef"
            class="new-group-input"
            v-model="newSubGroupName"
            placeholder="Sub-group name…"
            @keydown.enter="commitAddSubGroup"
            @keydown.escape="cancelAddSubGroup"
            @blur="cancelAddSubGroup"
          />
          <button class="btn-icon-sm btn-confirm" title="Create" @mousedown.prevent="commitAddSubGroup">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </button>
          <button class="btn-icon-sm btn-icon-sm--danger btn-cancel" title="Cancel" @mousedown.prevent="cancelAddSubGroup">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <!-- Scene rows (buttons) -->
        <template v-for="(btnId, idx) in group.buttonIds" :key="btnId">
          <div v-if="showDropBefore(idx)" class="drop-indicator" />
          <div
            v-if="buttonById(btnId)"
            class="scene-row group-scene"
            draggable="false"
            @dragstart="editMode && onButtonDragStart($event, buttonById(btnId)!)"
            @dragend="onButtonDragEnd($event)"
            @dragover="editMode && onRowDragOver($event, idx)"
            @drop="onDrop($event)"
          >
            <span v-if="editMode" class="drag-handle" draggable="false" @mousedown="onHandleMouseDown($event)" title="Drag to reorder">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/>
                <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>
                <circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/>
              </svg>
            </span>
            <div class="btn-card-wrap">
              <ButtonCard
                :button="buttonById(btnId)!"
                :edit-mode="editMode"
                @launch="emit('launch', $event)"
                @edit="emit('open-edit', $event)"
                @delete="emit('request-delete-button', $event)"
              />
            </div>
          </div>
        </template>
        <div v-if="showDropAfter(group.buttonIds.length)" class="drop-indicator" />

        <!-- Recursive child groups -->
        <SceneGroupNode
          v-for="child in group.children"
          :key="child.id"
          :group="child"
          :depth="depth + 1"
          :buttons="buttons"
          :roots="roots"
          @save-groups="emit('save-groups', $event)"
          @launch="emit('launch', $event)"
          @open-edit="emit('open-edit', $event)"
          @request-delete-button="emit('request-delete-button', $event)"
          @open-create="emit('open-create', $event)"
          @request-delete-group="$emit('request-delete-group', $event)"
        />

        <!-- Empty state -->
        <div
          v-if="group.buttonIds.length === 0 && group.children.length === 0"
          class="group-empty"
          @dragover="onZoneDragOver($event, 0)"
          @drop="onDrop($event)"
        >
          Drop here or press <strong>+</strong>
        </div>
      </div>
    </template>

    <!-- Collapsed drop bar -->
    <div
      v-if="group.collapsed"
      class="collapsed-drop-bar"
      :class="{ 'collapsed-drop-bar--active': dropTarget?.parentId === group.id }"
      @dragover="onZoneDragOver($event, group.buttonIds.length)"
      @drop="onDrop($event)"
    />
  </div>
</template>

<style scoped>
/* ── Group ── */
.scene-group {
  display: flex;
  flex-direction: column;
  margin-bottom: 4px;
}

.scene-group--nested {
  border-left: 2px solid rgba(57,108,216,0.18);
  margin-left: 6px;
  padding-left: 6px;
  margin-bottom: 2px;
}

.group-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 2px;
  border-radius: 6px;
  user-select: none;
  cursor: default;
}

.group-header[draggable="true"] { cursor: grabbing; }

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

.drag-handle--group {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 22px;
  cursor: grab;
  color: #ccc;
  border-radius: 3px;
  transition: color 0.12s;
}

.drag-handle--group:hover { color: #888; }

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
.btn-confirm { color: #2eaa5a; }
.btn-confirm:hover { background: rgba(46,170,90,0.12); border-color: transparent; }

/* ── Group body ── */
.group-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* ── New sub-group inline input ── */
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

/* ── Scene row ── */
.scene-row {
  display: flex;
  align-items: center;
}

.group-scene { padding-left: 4px; }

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

@media (prefers-color-scheme: dark) {
  .scene-group--nested { border-left-color: rgba(57,108,216,0.3); }
  .group-name { color: #bbb; }
  .group-empty { border-color: #444; color: #666; }
  .collapse-btn:hover { background: rgba(255,255,255,0.08); color: #ddd; }
  .btn-icon-sm:hover { background: rgba(57, 108, 216, 0.2); }
  .btn-icon-sm--danger:hover { background: rgba(216, 70, 70, 0.2); }
}
</style>
