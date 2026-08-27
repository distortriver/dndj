<script setup lang="ts">
import { computed, inject, ref, nextTick, defineAsyncComponent, type Ref } from "vue";
import type { LinkButton, SceneGroup } from "../types";
import { groupItems } from "../sceneTree";
import { generateId } from "../composables/useStore";
import { injectEditMode } from "../composables/useEditMode";
import ButtonCard from "./ButtonCard.vue";

// Lazy self-reference to support recursion
const SceneGroupNode = defineAsyncComponent(() => import("./SceneGroupNode.vue"));

const { editMode } = injectEditMode();

const props = defineProps<{
    group: SceneGroup;
    depth: number;
    buttons: LinkButton[];
    /** The full root sceneGroups array — used to compute & emit updates */
    roots: SceneGroup[];
    /** Parent group id, or null when this node sits at root level */
    parentId: string | null;
    /** Position of this node within its parent's children (or the root array) */
    index: number;
}>();

const emit = defineEmits<{
    "save-groups": [groups: SceneGroup[]];
    launch: [button: LinkButton];
    "open-edit": [button: LinkButton];
    "request-delete-button": [button: LinkButton];
    "open-create": [groupId: string];
    "request-delete-group": [group: SceneGroup];
}>();

// ── Shared drag state (owned by ScenesPanel) ─────────────────
// Drop targeting is resolved centrally by ScenesPanel: nodes publish their
// position through data-* attributes and only render the resulting highlight.
// Keeping hit-testing in one place avoids the competing per-element dragover
// handlers that used to fight over the target.
interface DragState {
    kind: "button" | "group";
    id: string;
}

interface DropVisual {
    line: { top: number; left: number; width: number } | null;
    nestGroupId: string | null;
}

const drag = inject<Ref<DragState | null>>("drag")!;
const dropVisual = inject<Ref<DropVisual | null>>("dropVisual")!;

// ── Tree helpers ────────────────────────────────────────────
/** This group's scenes and sub-groups in a single display order. */
const items = computed(() => groupItems(props.group));

function buttonById(id: string): LinkButton | undefined {
    return props.buttons.find((b) => b.id === id);
}

function cloneTree(groups: SceneGroup[]): SceneGroup[] {
    return groups.map((g) => ({
        ...g,
        buttonIds: [...g.buttonIds],
        children: cloneTree(g.children),
    }));
}

function findGroup(id: string, nodes: SceneGroup[]): SceneGroup | undefined {
    for (const n of nodes) {
        if (n.id === id) return n;
        const found = findGroup(id, n.children);
        if (found) return found;
    }
    return undefined;
}

// ── Collapse toggle ──────────────────────────────────────────
function toggleCollapse() {
    const groups = cloneTree(props.roots);
    const g = findGroup(props.group.id, groups);
    if (g) g.collapsed = !g.collapsed;
    emit("save-groups", groups);
}

/**
 * The whole header toggles, not just the chevron. Clicks that belong to a
 * control inside the header (drag handle, action buttons, the rename input)
 * are left alone, and the second click of a double-click is ignored so that
 * double-clicking the name to rename does not toggle twice.
 */
function onHeaderClick(e: MouseEvent) {
    const el = e.target as HTMLElement | null;
    if (el?.closest(".drag-handle, .group-actions, input")) return;
    if (e.detail > 1) return;
    toggleCollapse();
}

/** Double-click the name to rename — undo the toggle the first click caused. */
function onNameDblClick() {
    if (!editMode.value) return;
    toggleCollapse();
    startRename();
}

// ── Inline rename ────────────────────────────────────────────
const renamingGroupId = ref<string | null>(null);
const renameValue = ref("");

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
        emit("save-groups", groups);
    }
    renamingGroupId.value = null;
}

function abortRename() {
    renamingGroupId.value = null;
}

// ── Add sub-group ────────────────────────────────────────────
const addingSubGroup = ref(false);
const newSubGroupName = ref("");
const newSubGroupInputRef = ref<HTMLInputElement | null>(null);

async function startAddSubGroup() {
    addingSubGroup.value = true;
    newSubGroupName.value = "";
    await nextTick();
    newSubGroupInputRef.value?.focus();
}

function commitAddSubGroup() {
    const name = newSubGroupName.value.trim();
    if (name) {
        const newNode: SceneGroup = {
            id: generateId(),
            name,
            collapsed: false,
            buttonIds: [],
            children: [],
        };
        const groups = cloneTree(props.roots);
        const parent = findGroup(props.group.id, groups);
        if (parent) parent.children.push(newNode);
        emit("save-groups", groups);
    }
    addingSubGroup.value = false;
    newSubGroupName.value = "";
}

function cancelAddSubGroup() {
    addingSubGroup.value = false;
    newSubGroupName.value = "";
}

// ── Drag sources ──────────────────────────────────────────────
// Rows and headers are only `draggable` while their handle is held down, so a
// plain click on a card or a header button never starts a drag.
function arm(e: MouseEvent, selector: string) {
    const el = (e.currentTarget as HTMLElement).closest(selector) as HTMLElement | null;
    if (!el) return;
    el.setAttribute("draggable", "true");
    window.addEventListener("mouseup", () => el.setAttribute("draggable", "false"), { once: true });
}

function onHandleMouseDown(e: MouseEvent) {
    arm(e, ".scene-row");
}

function onGroupHandleMouseDown(e: MouseEvent) {
    arm(e, ".group-header");
}

function onButtonDragStart(e: DragEvent, btn: LinkButton) {
    drag.value = { kind: "button", id: btn.id };
    e.dataTransfer!.effectAllowed = "move";
    e.dataTransfer!.setData("text/plain", btn.id);
    e.stopPropagation();
}

function onGroupDragStart(e: DragEvent) {
    drag.value = { kind: "group", id: props.group.id };
    e.dataTransfer!.effectAllowed = "move";
    e.dataTransfer!.setData("text/plain", props.group.id);
    e.stopPropagation();
}

function onDragEnd(e: DragEvent) {
    (e.currentTarget as HTMLElement).setAttribute("draggable", "false");
    drag.value = null;
    dropVisual.value = null;
}
</script>

<template>
    <div
        class="scene-group"
        :class="{
            'scene-group--nested': depth > 0,
            'scene-group--dragging': drag?.kind === 'group' && drag.id === group.id,
        }"
        :data-group-id="group.id"
    >
        <!-- Group header -->
        <div
            class="group-header"
            :class="{ 'group-header--nest': dropVisual?.nestGroupId === group.id }"
            draggable="false"
            :data-group-id="group.id"
            :data-parent-id="parentId ?? ''"
            :data-index="index"
            @dragstart="editMode && onGroupDragStart($event)"
            @dragend="onDragEnd($event)"
            @click="onHeaderClick($event)"
        >
            <!-- Drag handle for reordering the group -->
            <span
                v-if="editMode"
                class="drag-handle drag-handle--group"
                draggable="false"
                @mousedown="onGroupHandleMouseDown($event)"
                title="Drag to reorder group"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                >
                    <circle cx="9" cy="5" r="1.5" />
                    <circle cx="15" cy="5" r="1.5" />
                    <circle cx="9" cy="12" r="1.5" />
                    <circle cx="15" cy="12" r="1.5" />
                    <circle cx="9" cy="19" r="1.5" />
                    <circle cx="15" cy="19" r="1.5" />
                </svg>
            </span>

            <button class="collapse-btn" :class="{ collapsed: group.collapsed }" tabindex="-1">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <polyline points="6 9 12 15 18 9" />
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
            <span v-else class="group-name" @dblclick="onNameDblClick()">{{ group.name }}</span>

            <span class="group-count">({{ group.buttonIds.length }})</span>

            <div v-if="editMode" class="group-actions">
                <!-- Add scene to this group -->
                <button
                    class="btn-icon-sm"
                    title="Add scene to group"
                    @click="emit('open-create', group.id)"
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="12"
                        height="12"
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
                <!-- Add sub-group inside this group -->
                <button class="btn-icon-sm" title="Add sub-group" @click="startAddSubGroup">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.5"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <path
                            d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"
                        />
                        <line x1="12" y1="11" x2="12" y2="17" />
                        <line x1="9" y1="14" x2="15" y2="14" />
                    </svg>
                </button>
                <!-- Rename group -->
                <button class="btn-icon-sm" title="Rename group" @click="startRename">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.5"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                </button>
                <!-- Delete group -->
                <button
                    class="btn-icon-sm btn-icon-sm--danger"
                    title="Delete group"
                    @click="$emit('request-delete-group', group)"
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="12"
                        height="12"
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
                    <button
                        class="btn-icon-sm btn-confirm"
                        title="Create"
                        @mousedown.prevent="commitAddSubGroup"
                    >
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.5"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        >
                            <polyline points="20 6 9 17 4 12" />
                        </svg>
                    </button>
                    <button
                        class="btn-icon-sm btn-icon-sm--danger btn-cancel"
                        title="Cancel"
                        @mousedown.prevent="cancelAddSubGroup"
                    >
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.5"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        >
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                <!-- Scenes and sub-groups share one ordered list, so a sub-group can
             sit between two scenes. -->
                <template v-for="(item, idx) in items" :key="item.id">
                    <div
                        v-if="item.kind === 'button' && buttonById(item.id)"
                        class="scene-row group-scene"
                        :class="{
                            'scene-row--dragging': drag?.kind === 'button' && drag.id === item.id,
                        }"
                        draggable="false"
                        :data-btn-id="item.id"
                        :data-parent-id="group.id"
                        :data-index="idx"
                        @dragstart="editMode && onButtonDragStart($event, buttonById(item.id)!)"
                        @dragend="onDragEnd($event)"
                    >
                        <span
                            v-if="editMode"
                            class="drag-handle"
                            draggable="false"
                            @mousedown="onHandleMouseDown($event)"
                            title="Drag to reorder"
                        >
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                            >
                                <circle cx="9" cy="5" r="1.5" />
                                <circle cx="15" cy="5" r="1.5" />
                                <circle cx="9" cy="12" r="1.5" />
                                <circle cx="15" cy="12" r="1.5" />
                                <circle cx="9" cy="19" r="1.5" />
                                <circle cx="15" cy="19" r="1.5" />
                            </svg>
                        </span>
                        <div class="btn-card-wrap">
                            <ButtonCard
                                :button="buttonById(item.id)!"
                                :edit-mode="editMode"
                                @launch="emit('launch', $event)"
                                @edit="emit('open-edit', $event)"
                                @delete="emit('request-delete-button', $event)"
                            />
                        </div>
                    </div>

                    <SceneGroupNode
                        v-else-if="item.kind === 'group'"
                        :group="item.group"
                        :depth="depth + 1"
                        :buttons="buttons"
                        :roots="roots"
                        :parent-id="group.id"
                        :index="idx"
                        @save-groups="emit('save-groups', $event)"
                        @launch="emit('launch', $event)"
                        @open-edit="emit('open-edit', $event)"
                        @request-delete-button="emit('request-delete-button', $event)"
                        @open-create="emit('open-create', $event)"
                        @request-delete-group="$emit('request-delete-group', $event)"
                    />
                </template>

                <!-- Empty state — doubles as a generous "drop inside me" target -->
                <div v-if="items.length === 0" class="group-empty" :data-group-id="group.id">
                    Drop here or press <strong>+</strong>
                </div>
            </div>
        </template>
    </div>
</template>

<style scoped>
/* ── Group ── */
.scene-group {
    display: flex;
    flex-direction: column;
    margin-bottom: 2px;
}

.scene-group--nested {
    border-left: 2px solid rgba(57, 108, 216, 0.18);
    margin-left: 6px;
    padding-left: 6px;
    margin-bottom: 2px;
}

.group-header {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px 4px 2px;
    border-radius: 6px;
    user-select: none;
    cursor: pointer;
    transition: background 0.12s;
    margin-bottom: 4px;
    margin-top: 4px;
}

.group-header:hover {
    background: rgba(0, 0, 0, 0.05);
}

.group-header[draggable="true"] {
    cursor: grabbing;
}

/* The nest highlight must win over the hover tint while dragging. */
.group-header--nest,
.group-header--nest:hover {
    background: rgba(57, 108, 216, 0.16);
    box-shadow: inset 0 0 0 1.5px rgba(57, 108, 216, 0.55);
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

.collapse-btn:hover {
    color: #444;
    border-color: transparent;
    background: rgba(0, 0, 0, 0.06);
}
.collapse-btn.collapsed svg {
    transform: rotate(-90deg);
}
.collapse-btn svg {
    transition: transform 0.15s;
}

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

.drag-handle--group:hover {
    color: #888;
}

.group-name {
    font-size: 0.82em;
    font-weight: 600;
    color: #555;
    flex: 1;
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

.group-count {
    font-size: 0.75em;
    color: #aaa;
    flex-shrink: 0;
}

.group-actions {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
    transition: opacity 0.15s;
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

.btn-icon-sm:hover {
    background: rgba(57, 108, 216, 0.12);
    border-color: transparent;
}
.btn-icon-sm--danger {
    color: #d84646;
}
.btn-icon-sm--danger:hover {
    background: rgba(216, 70, 70, 0.12);
    border-color: transparent;
}
.btn-confirm {
    color: #2eaa5a;
}
.btn-confirm:hover {
    background: rgba(46, 170, 90, 0.12);
    border-color: transparent;
}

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

.drag-handle:hover {
    color: #888;
}
.scene-row:active .drag-handle {
    cursor: grabbing;
}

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

/* ── Drop feedback ──
   The insertion line itself lives in ScenesPanel and is absolutely positioned,
   so showing it never changes layout — that reflow was what made the pointer
   cross a midpoint it had not actually moved over, and the target flickered. */
.scene-group--dragging,
.scene-row--dragging {
    opacity: 0.4;
}

@media (prefers-color-scheme: dark) {
    .scene-group--nested {
        border-left-color: rgba(57, 108, 216, 0.3);
    }
    .group-name {
        color: #bbb;
    }
    .group-empty {
        border-color: #444;
        color: #666;
    }
    .group-header:hover {
        background: rgba(255, 255, 255, 0.06);
    }
    .collapse-btn:hover {
        background: rgba(255, 255, 255, 0.08);
        color: #ddd;
    }
    .btn-icon-sm:hover {
        background: rgba(57, 108, 216, 0.2);
    }
    .btn-icon-sm--danger:hover {
        background: rgba(216, 70, 70, 0.2);
    }
}
</style>
