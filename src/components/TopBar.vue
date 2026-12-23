<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import type { LinkButton, Monitor, MusicButton, Profile, SceneGroup } from "../types";
import { useImportExport } from "../composables/useImportExport";
import { injectEditMode } from "../composables/useEditMode";
import ProfileFormModal from "./ProfileFormModal.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import UpdateBadge from "./UpdateBadge.vue";

const props = defineProps<{
    monitors: Monitor[];
    profiles: Profile[];
    activeProfileId: string | null;
    buttons: LinkButton[];
    musicButtons: MusicButton[];
    sceneGroups: SceneGroup[];
    saveActiveButtons: (btns: LinkButton[]) => Promise<void>;
    saveActiveMusicButtons: (btns: MusicButton[]) => Promise<void>;
    saveActiveSceneGroups: (groups: SceneGroup[]) => Promise<void>;
}>();

const emit = defineEmits<{
    selectProfile: [id: string];
    createProfile: [name: string];
    renameProfile: [id: string, name: string];
    deleteProfile: [id: string];
    refreshMonitors: [];
    clearAllData: [];
}>();

const { editMode, toggleEditMode } = injectEditMode();

// ── Import / Export ───────────────────────────────────────
// Wrap props in getter-objects so useImportExport gets a reactive .value interface
const buttonsRef = {
    get value() {
        return props.buttons;
    },
};
const musicButtonsRef = {
    get value() {
        return props.musicButtons;
    },
};
const sceneGroupsRef = {
    get value() {
        return props.sceneGroups;
    },
};
const activeProfileNameRef = {
    get value() {
        return props.profiles.find((p) => p.id === props.activeProfileId)?.name ?? "profile";
    },
};
const { exportProfile, importProfile } = useImportExport(
    buttonsRef,
    musicButtonsRef,
    sceneGroupsRef,
    (btns: LinkButton[]) => props.saveActiveButtons(btns),
    (btns: MusicButton[]) => props.saveActiveMusicButtons(btns),
    (groups: SceneGroup[]) => props.saveActiveSceneGroups(groups),
    activeProfileNameRef
);

// ── Dropdown ──────────────────────────────────────────────
const dropdownRef = ref<HTMLElement | null>(null);
const dropdownOpen = ref(false);

function toggleDropdown() {
    dropdownOpen.value = !dropdownOpen.value;
}
function closeDropdown() {
    dropdownOpen.value = false;
}

function onDocumentClick(e: MouseEvent) {
    if (dropdownRef.value && !dropdownRef.value.contains(e.target as Node)) {
        closeDropdown();
    }
}

onMounted(() => document.addEventListener("click", onDocumentClick));
onUnmounted(() => document.removeEventListener("click", onDocumentClick));

function selectProfile(id: string) {
    dropdownOpen.value = false;
    emit("selectProfile", id);
}

const activeProfile = () => props.profiles.find((p) => p.id === props.activeProfileId) ?? null;

// ── Profile form modal ────────────────────────────────────
const profileFormVisible = ref(false);
const editingProfile = ref<Profile | null>(null);

function openCreate() {
    editingProfile.value = null;
    profileFormVisible.value = true;
    dropdownOpen.value = false;
}

function openEdit(p: Profile) {
    editingProfile.value = p;
    profileFormVisible.value = true;
    dropdownOpen.value = false;
}

function handleSaveProfile(name: string) {
    if (editingProfile.value) {
        emit("renameProfile", editingProfile.value.id, name);
    } else {
        emit("createProfile", name);
    }
    profileFormVisible.value = false;
}

// ── Profile delete confirm ────────────────────────────────
const confirmVisible = ref(false);
const pendingDeleteId = ref<string | null>(null);

function requestDelete(p: Profile) {
    pendingDeleteId.value = p.id;
    confirmVisible.value = true;
    dropdownOpen.value = false;
}

function confirmDelete() {
    if (pendingDeleteId.value) {
        emit("deleteProfile", pendingDeleteId.value);
    }
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

function cancelDelete() {
    confirmVisible.value = false;
    pendingDeleteId.value = null;
}

const pendingDeleteLabel = () =>
    props.profiles.find((p) => p.id === pendingDeleteId.value)?.name ?? "";

// ── Clear all data confirm ────────────────────────────────
const clearConfirmVisible = ref(false);

function requestClearAll() {
    clearConfirmVisible.value = true;
    dropdownOpen.value = false;
}

function confirmClearAll() {
    clearConfirmVisible.value = false;
    emit("clearAllData");
}
</script>

<template>
    <div class="topbar">
        <div class="topbar-left">
            <span class="app-title">DnDj</span>
            <UpdateBadge />

            <!-- Profile dropdown -->
            <div ref="dropdownRef" class="profile-dropdown-wrap" @click.stop>
                <button class="profile-trigger" @click="toggleDropdown">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        style="flex-shrink: 0"
                    >
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                    </svg>
                    <span class="profile-trigger-name">{{
                        activeProfile()?.name ?? "No profile"
                    }}</span>
                    <svg
                        class="profile-trigger-caret"
                        :class="{ 'profile-trigger-caret--open': dropdownOpen }"
                        xmlns="http://www.w3.org/2000/svg"
                        width="11"
                        height="11"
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
            </div>

            <div v-if="dropdownOpen" class="profile-dropdown">
                <div class="profile-dropdown-list">
                    <button
                        v-for="p in profiles"
                        :key="p.id"
                        class="profile-dropdown-item"
                        :class="{ 'profile-dropdown-item--active': activeProfileId === p.id }"
                        @click="selectProfile(p.id)"
                    >
                        <span class="profile-dropdown-item-name">{{ p.name }}</span>
                        <span class="profile-dropdown-item-actions">
                            <span
                                class="profile-item-btn"
                                title="Rename"
                                role="button"
                                tabindex="0"
                                @click.stop="openEdit(p)"
                                @keydown.enter.stop="openEdit(p)"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="11"
                                    height="11"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2.5"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                >
                                    <path
                                        d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
                                    />
                                    <path
                                        d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"
                                    />
                                </svg>
                            </span>
                            <span
                                v-if="profiles.length > 1"
                                class="profile-item-btn profile-item-btn--danger"
                                title="Delete"
                                role="button"
                                tabindex="0"
                                @click.stop="requestDelete(p)"
                                @keydown.enter.stop="requestDelete(p)"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="11"
                                    height="11"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2.5"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                >
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                    <path d="M10 11v6M14 11v6" />
                                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                </svg>
                            </span>
                        </span>
                    </button>
                </div>
                <div class="profile-dropdown-footer">
                    <button class="profile-new-btn" @click.stop="openCreate">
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
                        New profile
                    </button>
                </div>
            </div>
        </div>

        <div class="topbar-actions">
            <span class="monitor-count"
                >{{ monitors.length }} monitor{{ monitors.length !== 1 ? "s" : "" }}</span
            >
            <button
                class="btn-edit-mode"
                :class="{ 'btn-edit-mode--active': editMode }"
                title="Toggle edit mode"
                @click="toggleEditMode()"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="13"
                    height="13"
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
            <button class="btn-refresh" title="Refresh monitors" @click="emit('refreshMonitors')">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <polyline points="23 4 23 10 17 10" />
                    <polyline points="1 20 1 14 7 14" />
                    <path
                        d="M3.51 9a9 9 0 0 1 14.36-3.36L23 10M1 14l5.13 4.36A9 9 0 0 0 20.49 15"
                    />
                </svg>
            </button>
            <button class="btn-icon-toolbar" title="Import into profile" @click="importProfile">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
            </button>
            <button class="btn-icon-toolbar" title="Export profile" @click="exportProfile">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
            </button>
            <button
                v-if="false"
                class="btn-icon-toolbar btn-debug-clear"
                title="[DEBUG] Clear all data"
                @click="requestClearAll"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6M14 11v6" />
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                </svg>
            </button>
        </div>
    </div>

    <ProfileFormModal
        :visible="profileFormVisible"
        :initial="editingProfile"
        @save="handleSaveProfile"
        @close="profileFormVisible = false"
    />

    <ConfirmDialog
        :visible="confirmVisible"
        title="Delete profile?"
        :message="`'${pendingDeleteLabel()}' and all its scenes & tracks will be permanently removed.`"
        confirm-label="Delete"
        :danger="true"
        @confirm="confirmDelete"
        @cancel="cancelDelete"
    />

    <ConfirmDialog
        :visible="clearConfirmVisible"
        title="Clear all data?"
        message="Every profile, scene and track will be permanently deleted. This cannot be undone."
        confirm-label="Clear everything"
        :danger="true"
        @confirm="confirmClearAll"
        @cancel="clearConfirmVisible = false"
    />
</template>

<style scoped>
.topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 18px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.08);
    background: inherit;
    z-index: 10;
    gap: 10px;
}
.topbar-left {
    display: flex;
    gap: 10px;
    position: relative;
}

.app-title {
    font-weight: 700;
    font-size: 1.1em;
    letter-spacing: 0.04em;
    flex-shrink: 0;
}

.topbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
}

.monitor-count {
    font-size: 0.8em;
    color: #888;
}

/* ── Profile dropdown ────────────────────────────────────────────── */
.profile-dropdown-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
    max-width: 220px;
}

.profile-trigger {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 5px 10px;
    border-radius: 8px;
    font-size: 0.85em;
    font-weight: 600;
    background: rgba(0, 0, 0, 0.05);
    border: 1px solid rgba(0, 0, 0, 0.08);
    box-shadow: none;
    color: inherit;
    cursor: pointer;
    text-align: left;
    overflow: hidden;
}

.profile-trigger:hover {
    border-color: #396cd8;
    background: rgba(57, 108, 216, 0.07);
}

.profile-trigger-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.profile-trigger-caret {
    flex-shrink: 0;
    transition: transform 0.18s;
}

.profile-trigger-caret--open {
    transform: rotate(180deg);
}

.profile-dropdown {
    position: absolute;
    top: calc(100% + 5px);
    left: 0;
    min-width: 200px;
    max-width: 280px;
    background: #fff;
    border: 1px solid rgba(0, 0, 0, 0.1);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    z-index: 200;
    overflow: hidden;
}

.profile-dropdown-list {
    max-height: 220px;
    overflow-y: auto;
    padding: 4px 0;
}

.profile-dropdown-item {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 8px 12px;
    font-size: 0.88em;
    font-weight: 500;
    background: transparent;
    border: none;
    border-radius: 0;
    box-shadow: none;
    color: inherit;
    cursor: pointer;
    text-align: left;
}

.profile-dropdown-item:hover {
    background: rgba(57, 108, 216, 0.07);
    border-color: transparent;
}

.profile-dropdown-item--active {
    background: rgba(57, 108, 216, 0.1);
    color: #396cd8;
    font-weight: 700;
}

.profile-dropdown-item--active:hover {
    background: rgba(57, 108, 216, 0.15);
    border-color: transparent;
}

.profile-dropdown-item-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.profile-dropdown-item-actions {
    display: none;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
}

.profile-dropdown-item:hover .profile-dropdown-item-actions,
.profile-dropdown-item--active .profile-dropdown-item-actions {
    display: inline-flex;
}

.profile-item-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    opacity: 0.6;
    transition:
        opacity 0.12s,
        background 0.12s;
    cursor: pointer;
}

.profile-item-btn:hover {
    opacity: 1;
    background: rgba(57, 108, 216, 0.15);
}

.profile-item-btn--danger:hover {
    background: rgba(216, 70, 70, 0.15);
    color: #d84646;
    opacity: 1;
}

.profile-dropdown-footer {
    border-top: 1px solid rgba(0, 0, 0, 0.07);
    padding: 4px;
}

.profile-new-btn {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 7px 10px;
    font-size: 0.84em;
    font-weight: 600;
    background: transparent;
    border: none;
    border-radius: 7px;
    box-shadow: none;
    color: #396cd8;
    cursor: pointer;
}

.profile-new-btn:hover {
    background: rgba(57, 108, 216, 0.08);
    border-color: transparent;
}

/* ── Toolbar buttons ─────────────────────────────────────────────── */
.btn-refresh,
.btn-icon-toolbar,
.btn-edit-mode {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    width: 32px;
    height: 32px;
    border-radius: 8px;
}

.btn-edit-mode--active {
    background: #396cd8;
    border-color: #396cd8;
    color: #fff;
}

.btn-edit-mode--active:hover {
    background: #2a55b8;
    border-color: #2a55b8;
    color: #fff;
}

.btn-debug-clear {
    color: #d84646;
    border-color: rgba(216, 70, 70, 0.3);
}

.btn-debug-clear:hover {
    background: rgba(216, 70, 70, 0.1);
    border-color: #d84646;
}

/* Dark mode */
@media (prefers-color-scheme: dark) {
    .topbar {
        border-bottom-color: rgba(255, 255, 255, 0.08);
    }
    .profile-trigger {
        background: rgba(255, 255, 255, 0.06);
        border-color: rgba(255, 255, 255, 0.1);
    }
    .profile-trigger:hover {
        background: rgba(57, 108, 216, 0.15);
    }
    .profile-dropdown {
        background: #242424;
        border-color: rgba(255, 255, 255, 0.1);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    }
    .profile-dropdown-footer {
        border-top-color: rgba(255, 255, 255, 0.08);
    }
    .profile-dropdown-item:hover {
        background: rgba(57, 108, 216, 0.15);
    }
    .profile-dropdown-item--active {
        background: rgba(57, 108, 216, 0.18);
    }
}
</style>
