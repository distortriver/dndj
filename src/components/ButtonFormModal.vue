<script setup lang="ts">
import { ref, shallowRef, computed, watch, onMounted, onUnmounted } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { convertFileSrc } from "@tauri-apps/api/core";
import { appDataDir, join } from "@tauri-apps/api/path";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { BaseDirectory, mkdir, writeFile } from "@tauri-apps/plugin-fs";
import type { LinkButton } from "../types";

const DISPLAY_COUNT = 3;

const props = defineProps<{
    visible: boolean;
    initial?: LinkButton | null;
}>();

const emit = defineEmits<{
    save: [button: Omit<LinkButton, "id">];
    close: [];
}>();

const label = ref("");
const url = ref("");
const monitorIndex = ref(0);
const fullscreen = ref(true);

// Image mode state
const imageMode = ref(false);
/**
 * The PENDING image (not yet saved to app data dir): an absolute path when picked
 * in the dialog, a File when dropped — the DOM never exposes a dropped file's path.
 */
const pendingImage = shallowRef<string | File | null>(null);
/** Preview asset URL shown in the drop zone. */
const previewSrc = ref<string | null>(null);
/** Stored path from a previous save (editing mode). */
const existingImagePath = ref<string | null>(null);
/** Image rotation in degrees (0, 90, 180, 270). */
const imageRotation = ref(0);

/** Ref to the drop-zone element for measuring its size. */
const dropZoneEl = ref<HTMLElement | null>(null);
/** Natural dimensions of the loaded preview image. */
const previewNaturalW = ref(0);
const previewNaturalH = ref(0);

/** Computed transform for the preview image that keeps it inside the drop zone on rotation. */
const previewTransform = computed(() => {
    const deg = imageRotation.value;
    const sideways = deg === 90 || deg === 270;
    if (!sideways || !dropZoneEl.value || !previewNaturalW.value || !previewNaturalH.value) {
        return deg === 0 ? "" : `rotate(${deg}deg)`;
    }
    // Drop zone container dimensions
    const zw = dropZoneEl.value.clientWidth;
    const zh = dropZoneEl.value.clientHeight;
    // The image is naturally constrained to max (zw × 180px) by CSS before transform.
    // After 90/270° rotation, its rendered bounding box swaps w↔h.
    // Compute rendered size respecting max-width/max-height constraints:
    const iw = previewNaturalW.value;
    const ih = previewNaturalH.value;
    const scaleToFit = Math.min(zw / iw, 180 / ih, 1);
    const renderedW = iw * scaleToFit;
    const renderedH = ih * scaleToFit;
    // After rotation the bounding box is renderedH wide × renderedW tall.
    const scaleX = zw / renderedH;
    const scaleY = zh / renderedW;
    const scale = Math.min(scaleX, scaleY, 1);
    return `rotate(${deg}deg) scale(${scale})`;
});

const isDragOver = ref(false);

function reset() {
    if (props.initial) {
        label.value = props.initial.label;
        url.value = props.initial.url ?? "";
        monitorIndex.value = props.initial.monitorIndex;
        fullscreen.value = props.initial.fullscreen;
        imageMode.value = props.initial.imageMode ?? false;
        existingImagePath.value = props.initial.imagePath ?? null;
        imageRotation.value = props.initial.imageRotation ?? 0;
        pendingImage.value = null;
        // Show preview for existing stored image using convertFileSrc
        previewSrc.value = props.initial.imagePath ? convertFileSrc(props.initial.imagePath) : null;
    } else {
        label.value = "";
        url.value = "";
        monitorIndex.value = 0;
        fullscreen.value = true;
        // New scenes default to an image source — the common case.
        imageMode.value = true;
        imageRotation.value = 0;
        pendingImage.value = null;
        previewSrc.value = null;
        existingImagePath.value = null;
    }
    isDragOver.value = false;
}

watch(
    () => props.visible,
    (v) => {
        if (v) reset();
    }
);

// ── Image picking ─────────────────────────────────────────

function isValidImageType(name: string): boolean {
    return /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(name);
}

async function pickImage() {
    const result = await dialogOpen({
        title: "Select image",
        multiple: false,
        filters: [
            { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"] },
        ],
    });
    if (!result) return;
    loadImagePreview(result as string);
}

/**
 * Store the pending image and build its preview URL. For a path, convertFileSrc()
 * returns the correct asset-protocol URL for the current platform:
 *   Windows → http://asset.localhost/C:/path/to/file
 *   macOS/Linux → asset://localhost/path/to/file
 */
function loadImagePreview(image: string | File) {
    pendingImage.value = image;
    existingImagePath.value = null; // new pick replaces existing
    previewSrc.value =
        typeof image === "string" ? convertFileSrc(image) : URL.createObjectURL(image);
}

watch(previewSrc, (_, old) => {
    if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
});

// ── Drag-and-drop of image files ──────────────────────────
// DOM events, not Tauri's onDragDropEvent: that one needs `dragDropEnabled: true`,
// which on Windows kills the HTML5 drag & drop the scene tree is built on.
// Listening on the window accepts a drop anywhere while the form is open; any other
// file drop is refused instead of being left to the webview's default handling.

function isFileDrag(e: DragEvent): boolean {
    return e.dataTransfer?.types.includes("Files") ?? false;
}

function onDragOver(e: DragEvent) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    isDragOver.value = props.visible && imageMode.value;
    e.dataTransfer!.dropEffect = isDragOver.value ? "copy" : "none";
}

function onDragLeave(e: DragEvent) {
    // relatedTarget is null only when the pointer leaves the window itself
    if (!e.relatedTarget) isDragOver.value = false;
}

function onDrop(e: DragEvent) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    isDragOver.value = false;
    if (!props.visible || !imageMode.value) return;
    const image = [...e.dataTransfer!.files].find((f) => isValidImageType(f.name));
    if (image) loadImagePreview(image);
}

onMounted(() => {
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
});

onUnmounted(() => {
    window.removeEventListener("dragover", onDragOver);
    window.removeEventListener("dragleave", onDragLeave);
    window.removeEventListener("drop", onDrop);
});

function clearImage() {
    pendingImage.value = null;
    previewSrc.value = null;
    existingImagePath.value = null;
    previewNaturalW.value = 0;
    previewNaturalH.value = 0;
}

function rotateImageCW() {
    imageRotation.value = (imageRotation.value + 90) % 360;
}

function rotateImageCCW() {
    imageRotation.value = (imageRotation.value + 270) % 360;
}

// ── Submission ────────────────────────────────────────────

/** Copy the image into <AppData>/scene_images and return its absolute path. */
async function saveImage(image: string | File): Promise<string> {
    const srcName = typeof image === "string" ? image : image.name;
    const ext = srcName.split(/[/\\]/).pop()?.split(".").pop() ?? "png";
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    if (typeof image === "string") {
        return invoke<string>("save_scene_image", { srcPath: image, fileName });
    }
    const baseDir = BaseDirectory.AppData;
    await mkdir("scene_images", { baseDir, recursive: true });
    await writeFile(`scene_images/${fileName}`, new Uint8Array(await image.arrayBuffer()), {
        baseDir,
    });
    return join(await appDataDir(), "scene_images", fileName);
}

async function submit() {
    const trimmedLabel = label.value.trim();
    if (!trimmedLabel) return;

    if (imageMode.value) {
        let finalImagePath = existingImagePath.value;

        if (pendingImage.value) {
            try {
                finalImagePath = await saveImage(pendingImage.value);
            } catch (e) {
                console.error("Failed to save image:", e);
                return;
            }
        }

        if (!finalImagePath) return;

        emit("save", {
            label: trimmedLabel,
            url: "",
            imagePath: finalImagePath,
            imageMode: true,
            imageRotation: imageRotation.value,
            monitorIndex: monitorIndex.value,
            fullscreen: fullscreen.value,
        });
    } else {
        const trimmedUrl = url.value.trim();
        if (!trimmedUrl) return;
        emit("save", {
            label: trimmedLabel,
            url: trimmedUrl,
            imagePath: undefined,
            imageMode: false,
            monitorIndex: monitorIndex.value,
            fullscreen: fullscreen.value,
        });
    }
}

function isSubmitDisabled() {
    if (!label.value.trim()) return true;
    if (imageMode.value) {
        return !pendingImage.value && !existingImagePath.value;
    }
    return !url.value.trim();
}

function onOverlayClick(e: MouseEvent) {
    if ((e.target as HTMLElement).classList.contains("modal-overlay")) {
        emit("close");
    }
}
</script>

<template>
    <Teleport to="body">
        <div v-if="props.visible" class="modal-overlay" @click="onOverlayClick">
            <div class="modal" role="dialog" aria-modal="true">
                <h2 class="modal-title">{{ props.initial ? "Edit Button" : "New Button" }}</h2>

                <!-- Label -->
                <div class="form-group">
                    <label for="btn-label">Label</label>
                    <input
                        id="btn-label"
                        v-model="label"
                        type="text"
                        placeholder="My Scene"
                        autocomplete="off"
                    />
                </div>

                <!-- Mode tabs -->
                <div class="form-group">
                    <label>Source</label>
                    <div class="mode-tabs">
                        <button
                            type="button"
                            class="mode-tab"
                            :class="{ 'mode-tab--active': !imageMode }"
                            @click="imageMode = false"
                        >
                            URL
                        </button>
                        <button
                            type="button"
                            class="mode-tab"
                            :class="{ 'mode-tab--active': imageMode }"
                            @click="imageMode = true"
                        >
                            Image
                        </button>
                    </div>
                </div>

                <!-- URL input -->
                <div v-if="!imageMode" class="form-group">
                    <label for="btn-url">URL</label>
                    <input
                        id="btn-url"
                        v-model="url"
                        type="url"
                        placeholder="https://example.com"
                        autocomplete="off"
                    />
                </div>

                <!-- Image drop zone -->
                <div v-else class="form-group">
                    <label>Image file</label>
                    <div
                        class="drop-zone"
                        :class="{
                            'drop-zone--over': isDragOver,
                            'drop-zone--filled': previewSrc || existingImagePath,
                        }"
                        @click="pickImage"
                        ref="dropZoneEl"
                    >
                        <!-- Preview -->
                        <img
                            v-if="previewSrc"
                            :src="previewSrc"
                            class="drop-preview"
                            alt="Preview"
                            :style="{ transform: previewTransform }"
                            @load="
                                (e) => {
                                    previewNaturalW = (e.target as HTMLImageElement).naturalWidth;
                                    previewNaturalH = (e.target as HTMLImageElement).naturalHeight;
                                }
                            "
                        />
                        <div v-else-if="existingImagePath" class="drop-hint">
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="28"
                                height="28"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="1.5"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            >
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <polyline points="21 15 16 10 5 21" />
                            </svg>
                            <span>Image stored</span>
                            <span class="drop-hint-sub">Click or drag to replace</span>
                        </div>
                        <div v-else class="drop-hint">
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="32"
                                height="32"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="1.5"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            >
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <polyline points="21 15 16 10 5 21" />
                            </svg>
                            <span>Drop an image here</span>
                            <span class="drop-hint-sub">or click to browse</span>
                        </div>
                        <!-- Clear button -->
                        <button
                            v-if="previewSrc || existingImagePath"
                            type="button"
                            class="drop-clear"
                            title="Remove image"
                            @click.stop="clearImage"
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
                    <!-- Rotation controls -->
                    <div class="rotation-controls">
                        <button
                            type="button"
                            class="rotation-btn"
                            title="Rotate counter-clockwise"
                            @click="rotateImageCCW"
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
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                            </svg>
                            CCW
                        </button>
                        <span class="rotation-value">{{ imageRotation }}°</span>
                        <button
                            type="button"
                            class="rotation-btn"
                            title="Rotate clockwise"
                            @click="rotateImageCW"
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
                                <path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                                <path d="M21 3v5h-5" />
                            </svg>
                            CW
                        </button>
                    </div>
                </div>

                <!-- Monitor -->
                <div class="form-group">
                    <label>Display</label>
                    <div class="monitor-pills">
                        <button
                            v-for="idx in DISPLAY_COUNT"
                            :key="idx"
                            type="button"
                            class="pill"
                            :class="{ active: monitorIndex === idx - 1 }"
                            @click="monitorIndex = idx - 1"
                        >
                            Display {{ idx }}
                        </button>
                    </div>
                </div>

                <!-- Fullscreen toggle -->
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
                        {{ fullscreen ? "On" : "Off" }}
                    </button>
                </div>

                <!-- Actions -->
                <div class="modal-actions">
                    <button type="button" class="btn-secondary" @click="emit('close')">
                        Cancel
                    </button>
                    <button
                        type="button"
                        class="btn-primary"
                        :disabled="isSubmitDisabled()"
                        @click="submit"
                    >
                        {{ props.initial ? "Save" : "Create" }}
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
    width: 440px;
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

/* ── Mode tabs ───────────────────────────────────────────── */
.mode-tabs {
    display: flex;
    gap: 6px;
}

.mode-tab {
    padding: 0.3em 1em;
    font-size: 0.85em;
    border-radius: 999px;
    border: 1px solid #ccc;
    box-shadow: none;
    cursor: pointer;
    background: transparent;
}

.mode-tab:hover {
    border-color: #396cd8;
    color: #396cd8;
}

.mode-tab--active,
.mode-tab--active:hover {
    background: #396cd8;
    color: #fff;
    border-color: #396cd8;
    box-shadow: 0 0 0 3px rgba(57, 108, 216, 0.18);
}

/* ── Drop zone ───────────────────────────────────────────── */
.drop-zone {
    position: relative;
    border: 2px dashed #ccc;
    border-radius: 10px;
    min-height: 130px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    overflow: hidden;
    transition:
        border-color 0.15s,
        background 0.15s;
    background: transparent;
}

.drop-zone:hover,
.drop-zone--over {
    border-color: #396cd8;
    background: rgba(57, 108, 216, 0.05);
}

.drop-zone--filled {
    border-style: solid;
}

.drop-preview {
    display: block;
    max-width: 100%;
    max-height: 180px;
    object-fit: contain;
    border-radius: 6px;
    transform-origin: center center;
}

.drop-hint {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: #aaa;
    pointer-events: none;
}

.drop-hint span {
    font-size: 0.88em;
}

.drop-hint-sub {
    font-size: 0.75em !important;
    color: #bbb;
}

.drop-clear {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.5);
    border: none;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    box-shadow: none;
}

.drop-clear:hover {
    background: rgba(216, 70, 70, 0.85);
}

/* ── Rotation controls ───────────────────────────────────── */
.rotation-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin-top: 6px;
}

.rotation-btn {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0.25em 0.75em;
    font-size: 0.8em;
    border-radius: 999px;
    border: 1px solid #ccc;
    background: transparent;
    cursor: pointer;
    box-shadow: none;
}

.rotation-btn:hover {
    border-color: #396cd8;
    color: #396cd8;
}

.rotation-value {
    font-size: 0.85em;
    font-weight: 600;
    color: #555;
    min-width: 36px;
    text-align: center;
}

/* ── Monitor pills ───────────────────────────────────────── */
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

/* ── Toggle ──────────────────────────────────────────────── */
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

/* ── Actions ─────────────────────────────────────────────── */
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

/* ── Dark mode ───────────────────────────────────────────── */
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

    .mode-tab {
        background: #2a2a2a;
        color: #f6f6f6;
        border-color: #555;
    }

    .mode-tab--active,
    .mode-tab--active:hover {
        background: #396cd8;
        color: #fff;
        border-color: #6d94e6;
        box-shadow: 0 0 0 3px rgba(57, 108, 216, 0.28);
    }

    .drop-zone {
        border-color: #555;
    }

    .drop-zone:hover,
    .drop-zone--over {
        border-color: #396cd8;
        background: rgba(57, 108, 216, 0.08);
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

    .toggle {
        background: #2a2a2a;
        color: #f6f6f6;
        border-color: #555;
    }

    .toggle--on {
        background: #396cd8;
        color: #fff;
        border-color: #6d94e6;
    }

    .rotation-btn {
        background: #2a2a2a;
        color: #f6f6f6;
        border-color: #555;
    }

    .rotation-value {
        color: #aaa;
    }
}
</style>
