<script setup lang="ts">
import { ref, provide, nextTick } from "vue";
import { invoke } from "@tauri-apps/api/core";
import type { LinkButton, SceneGroup } from "../types";
import { groupItems, withItems, type SceneItem } from "../sceneTree";
import { generateId } from "../composables/useStore";
import { injectEditMode } from "../composables/useEditMode";
import SceneGroupNode from "./SceneGroupNode.vue";
import ButtonFormModal from "./ButtonFormModal.vue";
import ConfirmDialog from "./ConfirmDialog.vue";

const { editMode } = injectEditMode();

const props = defineProps<{
    buttons: LinkButton[];
    sceneGroups: SceneGroup[];
}>();

const emit = defineEmits<{
    launch: [button: LinkButton];
    "save-buttons": [buttons: LinkButton[]];
    "save-groups": [groups: SceneGroup[]];
}>();

// ── Tree helpers ─────────────────────────────────────────────
function cloneTree(groups: SceneGroup[]): SceneGroup[] {
    return groups.map((g) => ({
        ...g,
        buttonIds: [...g.buttonIds],
        children: cloneTree(g.children),
    }));
}

function findGroup(id: string, nodes: SceneGroup[]): SceneGroup | null {
    for (const n of nodes) {
        if (n.id === id) return n;
        const found = findGroup(id, n.children);
        if (found) return found;
    }
    return null;
}

function containsGroup(id: string, nodes: SceneGroup[]): boolean {
    return nodes.some((n) => n.id === id || containsGroup(id, n.children));
}

/** True when `candidateId` is `ancestorId` itself or lives somewhere inside it. */
function isSelfOrDescendant(candidateId: string, ancestorId: string, nodes: SceneGroup[]): boolean {
    if (candidateId === ancestorId) return true;
    const anc = findGroup(ancestorId, nodes);
    return anc ? containsGroup(candidateId, anc.children) : false;
}

/** Where an item (scene or sub-group) currently sits, in its parent's item space. */
function locateItem(
    id: string,
    nodes: SceneGroup[]
): { parentId: string | null; index: number } | null {
    const rootIdx = nodes.findIndex((g) => g.id === id);
    if (rootIdx !== -1) return { parentId: null, index: rootIdx };

    const search = (list: SceneGroup[]): { parentId: string | null; index: number } | null => {
        for (const n of list) {
            const idx = groupItems(n).findIndex((i) => i.id === id);
            if (idx !== -1) return { parentId: n.id, index: idx };
            const found = search(n.children);
            if (found) return found;
        }
        return null;
    };
    return search(nodes);
}

/**
 * Remove a scene or a sub-group by id from anywhere in the tree. Returns the
 * new tree and, when a sub-group was removed, the detached subtree.
 */
function removeNode(id: string, nodes: SceneGroup[]): [SceneGroup[], SceneGroup | null] {
    let removed: SceneGroup | null = null;

    const walk = (list: SceneGroup[]): SceneGroup[] => {
        const kept: SceneGroup[] = [];
        for (const n of list) {
            if (n.id === id) {
                removed = n;
                continue;
            }
            const next = { ...n, children: walk(n.children) };
            kept.push(
                withItems(
                    next,
                    groupItems(next).filter((i) => i.id !== id)
                )
            );
        }
        return kept;
    };

    return [walk(nodes), removed];
}

/** Insert an item into `parentId` at `atIndex` (parentId null = root, groups only). */
function insertNode(
    item: SceneItem,
    parentId: string | null,
    atIndex: number,
    nodes: SceneGroup[]
): SceneGroup[] {
    const clamp = (i: number, len: number) => Math.max(0, Math.min(i, len));

    if (parentId === null) {
        if (item.kind !== "group") return nodes; // scenes always live inside a group
        const copy = [...nodes];
        copy.splice(clamp(atIndex, copy.length), 0, item.group);
        return copy;
    }

    return nodes.map((n) => {
        if (n.id === parentId) {
            const items = groupItems(n);
            items.splice(clamp(atIndex, items.length), 0, item);
            return { ...withItems(n, items), collapsed: false };
        }
        return { ...n, children: insertNode(item, parentId, atIndex, n.children) };
    });
}

/** Collect ALL button IDs in a subtree (for deletion) */
function collectButtonIds(group: SceneGroup): string[] {
    return [...group.buttonIds, ...group.children.flatMap(collectButtonIds)];
}

// ── Drag & drop ───────────────────────────────────────────────
// One resolver for the whole tree. Nodes publish their identity and position as
// data-* attributes; every dragover bubbles up to the list and is hit-tested
// here, so there is exactly one answer for "where would this land" at any
// moment instead of several handlers overwriting each other.
interface DragState {
    kind: "button" | "group";
    id: string;
}

interface DropTarget {
    /** 'insert' = become a sibling at `index`; 'nest' = go inside `parentId` */
    mode: "insert" | "nest";
    /** For 'insert': the parent to insert into (null = root). For 'nest': the group. */
    parentId: string | null;
    index: number;
}

interface DropVisual {
    line: { top: number; left: number; width: number } | null;
    nestGroupId: string | null;
}

/**
 * Fraction of a group header, centred, that means "drop inside this group".
 * The rest reorders the group against its siblings. Nesting stays easy because
 * the group's whole body is also a nest target — reordering only had the
 * root list, which is why swapping two sub-groups was nearly impossible.
 */
const HEADER_NEST_BAND = 0.2;

const listRef = ref<HTMLElement | null>(null);
const drag = ref<DragState | null>(null);
const dropTarget = ref<DropTarget | null>(null);
const dropVisual = ref<DropVisual | null>(null);

provide("drag", drag);
provide("dropVisual", dropVisual);

type Resolution = { target: DropTarget; visual: DropVisual } | "invalid" | "none";

/** Position an insertion line on an element's top or bottom edge, in list space. */
function lineOn(el: HTMLElement, edge: "top" | "bottom"): DropVisual {
    const list = listRef.value!;
    const r = el.getBoundingClientRect();
    const lr = list.getBoundingClientRect();
    return {
        line: {
            top: (edge === "top" ? r.top : r.bottom) - lr.top + list.scrollTop - 1,
            left: r.left - lr.left + list.scrollLeft,
            width: r.width,
        },
        nestGroupId: null,
    };
}

function nestInto(groupId: string, d: DragState): Resolution {
    if (d.kind === "group" && isSelfOrDescendant(groupId, d.id, props.sceneGroups))
        return "invalid";
    return {
        target: { mode: "nest", parentId: groupId, index: 0 },
        visual: { line: null, nestGroupId: groupId },
    };
}

/** Slot between root-level groups, used for the empty space around the tree. */
function rootSlot(e: DragEvent, list: HTMLElement): Resolution {
    const roots = Array.from(list.querySelectorAll(":scope > .scene-group")) as HTMLElement[];
    let index = roots.length;
    for (let i = 0; i < roots.length; i++) {
        const r = roots[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) {
            index = i;
            break;
        }
    }
    const atEnd = index >= roots.length;
    const anchor = atEnd ? roots[roots.length - 1] : roots[index];
    return {
        target: { mode: "insert", parentId: null, index },
        visual: anchor
            ? lineOn(anchor, atEnd ? "bottom" : "top")
            : { line: null, nestGroupId: null },
    };
}

function resolveTarget(e: DragEvent): Resolution {
    const d = drag.value;
    const list = listRef.value;
    const el = e.target as HTMLElement | null;
    if (!d || !list || !el || typeof el.closest !== "function") return "none";

    // A scene row. Scenes and sub-groups share one ordered list inside a group,
    // so a dragged subtree can take a slot between two scenes just like a scene can.
    const row = el.closest(".scene-row") as HTMLElement | null;
    if (row) {
        const parentId = row.dataset.parentId ?? "";
        if (d.kind === "group" && isSelfOrDescendant(parentId, d.id, props.sceneGroups))
            return "invalid";
        const r = row.getBoundingClientRect();
        const idx = Number(row.dataset.index);
        const after = e.clientY > r.top + r.height / 2;
        return {
            target: { mode: "insert", parentId, index: after ? idx + 1 : idx },
            visual: lineOn(row, after ? "bottom" : "top"),
        };
    }

    // A group header: edges reorder against its siblings, the middle band nests.
    const header = el.closest(".group-header") as HTMLElement | null;
    if (header) {
        const groupId = header.dataset.groupId ?? "";
        const r = header.getBoundingClientRect();
        const rel = r.height ? (e.clientY - r.top) / r.height : 0.5;
        const lo = 0.5 - HEADER_NEST_BAND / 2;
        const hi = 0.5 + HEADER_NEST_BAND / 2;
        if (rel >= lo && rel <= hi) return nestInto(groupId, d);

        const parentId = header.dataset.parentId || null;
        // Scenes cannot live at root level, so there is no slot beside a root group.
        if (d.kind === "button" && parentId === null) return nestInto(groupId, d);
        if (parentId && d.kind === "group" && isSelfOrDescendant(parentId, d.id, props.sceneGroups))
            return "invalid";
        const before = rel < lo;
        const idx = Number(header.dataset.index);
        return {
            target: { mode: "insert", parentId, index: before ? idx : idx + 1 },
            visual: lineOn(header, before ? "top" : "bottom"),
        };
    }

    // Explicit "inside me" zones.
    const zone = el.closest(".group-empty") as HTMLElement | null;
    if (zone) return nestInto(zone.dataset.groupId ?? "", d);

    // Anywhere else inside a group's body (padding, gaps between children).
    const group = el.closest(".scene-group") as HTMLElement | null;
    if (group) return nestInto(group.dataset.groupId ?? "", d);

    // Empty space in the panel — only groups can live at root level.
    if (d.kind !== "group") return "none";
    return rootSlot(e, list);
}

function sameTarget(a: DropTarget | null, b: DropTarget | null): boolean {
    if (!a || !b) return a === b;
    return a.mode === b.mode && a.parentId === b.parentId && a.index === b.index;
}

function sameVisual(a: DropVisual | null, b: DropVisual | null): boolean {
    if (!a || !b) return a === b;
    if (a.nestGroupId !== b.nestGroupId) return false;
    if (!a.line || !b.line) return a.line === b.line;
    return (
        Math.abs(a.line.top - b.line.top) < 0.5 &&
        Math.abs(a.line.left - b.line.left) < 0.5 &&
        Math.abs(a.line.width - b.line.width) < 0.5
    );
}

function clearDrop() {
    dropTarget.value = null;
    dropVisual.value = null;
}

function onListDragOver(e: DragEvent) {
    if (!drag.value || !editMode.value) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = "move";

    const res = resolveTarget(e);
    if (res === "none") return; // keep the last good target rather than flicker
    if (res === "invalid") {
        clearDrop();
        return;
    }
    // Only write when something actually changed — dragover fires continuously and
    // every write re-renders the tree.
    if (!sameTarget(dropTarget.value, res.target)) dropTarget.value = res.target;
    if (!sameVisual(dropVisual.value, res.visual)) dropVisual.value = res.visual;
}

function onListDragLeave(e: DragEvent) {
    const list = listRef.value;
    if (!list) return;
    // relatedTarget is unreliable (null when crossing certain nodes), so test the
    // pointer against the list box instead of guessing from the event graph.
    const r = list.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) {
        clearDrop();
    }
}

/** Build the item to re-insert, detaching it from wherever it currently sits. */
function detach(d: DragState, tree: SceneGroup[]): [SceneGroup[], SceneItem] | null {
    const [next, removed] = removeNode(d.id, tree);
    if (d.kind === "group") {
        return removed ? [next, { kind: "group", id: d.id, group: removed }] : null;
    }
    return [next, { kind: "button", id: d.id }];
}

function applyMove(d: DragState, t: DropTarget): SceneGroup[] | null {
    const src = props.sceneGroups;
    if (d.kind === "button" && t.parentId === null) return null;
    if (d.kind === "group" && t.parentId && isSelfOrDescendant(t.parentId, d.id, src)) return null;

    let index = t.index;
    if (t.mode === "nest") {
        if (!t.parentId) return null;
        index = Number.MAX_SAFE_INTEGER;
    } else {
        const from = locateItem(d.id, src);
        if (from && from.parentId === t.parentId) {
            // Pulling the item out first shifts every later slot in that parent up one.
            if (from.index < index) index--;
            if (from.index === index) return null; // dropped back where it started
        }
    }

    const detached = detach(d, cloneTree(src));
    if (!detached) return null;
    const [tree, item] = detached;
    return insertNode(item, t.parentId, index, tree);
}

function onDrop(e: DragEvent) {
    e.preventDefault();
    const d = drag.value;
    const t = dropTarget.value;
    drag.value = null;
    clearDrop();
    if (!d || !t) return;

    const groups = applyMove(d, t);
    if (groups) emit("save-groups", groups);
}

// ── Forwarded save-groups from child nodes ────────────────────
function onSaveGroups(groups: SceneGroup[]) {
    emit("save-groups", groups);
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

async function handleSave(data: Omit<LinkButton, "id">) {
    const currentBtns = [...props.buttons];
    let savedId: string;

    if (editingButton.value) {
        const prev = editingButton.value;
        if (prev.imageMode && prev.imagePath) {
            const imageChanged = data.imagePath !== prev.imagePath;
            const modeOff = !data.imageMode;
            if (imageChanged || modeOff) {
                invoke("delete_scene_image", { path: prev.imagePath }).catch(() => {});
            }
        }
        const idx = currentBtns.findIndex((b) => b.id === prev.id);
        if (idx !== -1) currentBtns[idx] = { ...data, id: prev.id };
        savedId = prev.id;
        emit("save-buttons", currentBtns);
    } else {
        savedId = generateId();
        currentBtns.push({ ...data, id: savedId });
        emit("save-buttons", currentBtns);

        if (targetGroupId.value) {
            // Insert into the target group (works at any nesting depth)
            const updatedGroups = insertNode(
                { kind: "button", id: savedId },
                targetGroupId.value,
                Number.MAX_SAFE_INTEGER,
                cloneTree(props.sceneGroups)
            );
            emit("save-groups", updatedGroups);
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
            invoke("delete_scene_image", { path: btn.imagePath }).catch(() => {});
        }
        const id = pendingDeleteId.value;
        emit(
            "save-buttons",
            props.buttons.filter((b) => b.id !== id)
        );
        emit("save-groups", removeNode(id, cloneTree(props.sceneGroups))[0]);
    }
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

function cancelDelete() {
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
    props.buttons.find((b) => b.id === pendingDeleteId.value)?.label ?? "";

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
                invoke("delete_scene_image", { path: btn.imagePath }).catch(() => {});
            }
        }
        emit(
            "save-buttons",
            props.buttons.filter((b) => !idsToRemove.has(b.id))
        );
        const [newGroups] = removeNode(group.id, cloneTree(props.sceneGroups));
        emit("save-groups", newGroups);
    }
    confirmGroupVisible.value = false;
    pendingDeleteGroup.value = null;
}

function cancelDeleteGroup() {
    confirmGroupVisible.value = false;
    pendingDeleteGroup.value = null;
}

const pendingDeleteGroupLabel = () => pendingDeleteGroup.value?.name ?? "";

// ── New root group ────────────────────────────────────────────
const addingGroup = ref(false);
const newGroupName = ref("");
const newGroupInputRef = ref<HTMLInputElement | null>(null);

async function startAddGroup() {
    addingGroup.value = true;
    newGroupName.value = "";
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
        emit("save-groups", [...props.sceneGroups, newGroup]);
    }
    addingGroup.value = false;
    newGroupName.value = "";
}

function cancelAddGroup() {
    addingGroup.value = false;
    newGroupName.value = "";
}
</script>

<template>
    <div class="column column--scenes">
        <div class="column-header">
            <span class="column-title">Scenes</span>
            <div class="header-actions">
                <button
                    v-if="editMode"
                    class="btn-add btn-add--group"
                    title="New root group"
                    @click="startAddGroup"
                >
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
                        <path
                            d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"
                        />
                        <line x1="12" y1="11" x2="12" y2="17" />
                        <line x1="9" y1="14" x2="15" y2="14" />
                    </svg>
                </button>
            </div>
        </div>

        <div
            ref="listRef"
            class="btn-list"
            :class="{ 'is-dragging': drag }"
            @dragover="onListDragOver($event)"
            @dragleave="onListDragLeave($event)"
            @drop="onDrop($event)"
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
                <button
                    class="btn-icon-sm btn-confirm"
                    title="Create"
                    @mousedown.prevent="commitAddGroup"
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
                    @mousedown.prevent="cancelAddGroup"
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

            <!-- ── Root-level group list ───────────────────────── -->
            <SceneGroupNode
                v-for="(group, idx) in sceneGroups"
                :key="group.id"
                :group="group"
                :depth="0"
                :buttons="buttons"
                :roots="sceneGroups"
                :parent-id="null"
                :index="idx"
                @save-groups="onSaveGroups"
                @launch="emit('launch', $event)"
                @open-edit="openEdit"
                @request-delete-button="requestDelete"
                @open-create="openCreate"
                @request-delete-group="requestDeleteGroup"
            />

            <!-- Insertion line — absolutely positioned so showing it never reflows
           the tree underneath the pointer. -->
            <div
                v-if="dropVisual?.line"
                class="drop-line"
                :style="{
                    top: dropVisual.line.top + 'px',
                    left: dropVisual.line.left + 'px',
                    width: dropVisual.line.width + 'px',
                }"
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
    border-right: 1px solid rgba(0, 0, 0, 0.08);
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

.btn-add:hover {
    background: #2a55b8;
    border-color: #2a55b8;
}

.btn-add--group {
    background: #5a5a7a;
    border-color: #5a5a7a;
}

.btn-add--group:hover {
    background: #444460;
    border-color: #444460;
}

.btn-list {
    display: flex;
    position: relative;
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

/* ── Drop indicator ──
   Absolutely positioned inside .btn-list (which scrolls with it) so that
   showing or moving the line never changes the layout being measured. */
.drop-line {
    position: absolute;
    height: 2px;
    background: #396cd8;
    border-radius: 2px;
    box-shadow: 0 0 0 1px rgba(57, 108, 216, 0.25);
    pointer-events: none;
    z-index: 5;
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
    .column--scenes {
        border-right-color: rgba(255, 255, 255, 0.08);
    }
}
</style>
