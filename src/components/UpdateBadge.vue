<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { check } from "@tauri-apps/plugin-updater";
import type { Update } from "@tauri-apps/plugin-updater";
import ConfirmDialog from "./ConfirmDialog.vue";

const RELEASES_URL = "https://github.com/distortriver/dndj/releases";

type Status = "idle" | "checking" | "latest" | "available" | "installing" | "error";

const version = ref("");
const status = ref<Status>("idle");
const update = shallowRef<Update | null>(null);
const progress = ref(0);
const errorText = ref("");
const confirmVisible = ref(false);

const text = computed(() => {
    switch (status.value) {
        case "checking":
            return "Checking…";
        case "latest":
            return "Up to date";
        case "available":
            return `Update to ${update.value?.version}`;
        case "installing":
            return progress.value < 100 ? `Downloading ${progress.value}%` : "Installing…";
        case "error":
            return update.value ? "Update failed" : "Can't check";
        default:
            return `v${version.value}`;
    }
});

const hint = computed(() => {
    if (status.value === "error") return `${errorText.value}\nClick to try again`;
    return status.value === "available" ? "Install the new version" : "Check for updates";
});

function fail(e: unknown) {
    console.error("Update error:", e);
    errorText.value = String(e);
    status.value = "error";
}

/** The check on startup is silent: being offline is no reason to bother anyone. */
async function lookForUpdate(silent: boolean) {
    if (!silent) status.value = "checking";
    try {
        update.value = await check({ timeout: 15_000 });
    } catch (e) {
        if (!silent) fail(e);
        return;
    }
    if (update.value) {
        status.value = "available";
    } else if (!silent) {
        status.value = "latest";
        setTimeout(() => {
            if (status.value === "latest") status.value = "idle";
        }, 3000);
    }
}

function onClick() {
    if (update.value) {
        confirmVisible.value = true;
    } else {
        lookForUpdate(false);
    }
}

async function install() {
    confirmVisible.value = false;
    status.value = "installing";
    progress.value = 0;
    let total = 0;
    let received = 0;
    try {
        // On Windows this never returns: the installer closes the app and starts the new version.
        await update.value!.downloadAndInstall((e) => {
            if (e.event === "Started") {
                total = e.data.contentLength ?? 0;
            } else if (e.event === "Progress") {
                received += e.data.chunkLength;
                if (total) progress.value = Math.floor((received / total) * 100);
            } else {
                progress.value = 100;
            }
        });
    } catch (e) {
        fail(e);
    }
}

onMounted(async () => {
    version.value = await getVersion();
    // A dev build would "update" the installed copy instead of itself.
    if (import.meta.env.PROD) lookForUpdate(true);
});
</script>

<template>
    <button
        class="update-badge"
        :class="`update-badge--${status}`"
        :title="hint"
        :disabled="status === 'checking' || status === 'installing'"
        aria-live="polite"
        @click="onClick"
    >
        {{ text }}
    </button>

    <ConfirmDialog
        :visible="confirmVisible"
        :title="`Update to ${update?.version}?`"
        message="DnDj will close together with the scenes on your displays, install the update and start again."
        confirm-label="Update & restart"
        cancel-label="Later"
        :danger="false"
        @confirm="install"
        @cancel="confirmVisible = false"
    >
        <a
            class="update-notes"
            :href="RELEASES_URL"
            @click.prevent="openUrl(`${RELEASES_URL}/tag/v${update?.version}`)"
            >What's new</a
        >
    </ConfirmDialog>
</template>

<style scoped>
.update-badge {
    flex-shrink: 0;
    align-self: center;
    padding: 2px 8px;
    border: 1px solid transparent;
    border-radius: 999px;
    box-shadow: none;
    background: transparent;
    color: #888;
    font-size: 0.75em;
    font-weight: 500;
    line-height: 1.6;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.update-badge:disabled {
    cursor: default;
}

.update-badge--available,
.update-badge--installing {
    background: #396cd8;
    color: #fff;
}

.update-badge--available:hover {
    background: #2a55b8;
}

.update-badge--error {
    color: #d84646;
}

.update-notes {
    font-size: 0.9em;
    color: #396cd8;
}
</style>
