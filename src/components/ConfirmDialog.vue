<script setup lang="ts">
const props = defineProps<{
    visible: boolean;
    title?: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
}>();

const emit = defineEmits<{
    confirm: [];
    cancel: [];
}>();

function onOverlayClick(e: MouseEvent) {
    if ((e.target as HTMLElement).classList.contains("confirm-overlay")) {
        emit("cancel");
    }
}
</script>

<template>
    <Teleport to="body">
        <div v-if="props.visible" class="confirm-overlay" @click="onOverlayClick">
            <div class="confirm-dialog" role="alertdialog" aria-modal="true">
                <h3 class="confirm-title">{{ props.title ?? "Are you sure?" }}</h3>
                <p v-if="props.message" class="confirm-message">{{ props.message }}</p>
                <slot />
                <div class="confirm-actions">
                    <button type="button" class="btn-secondary" @click="emit('cancel')">
                        {{ props.cancelLabel ?? "Cancel" }}
                    </button>
                    <button
                        type="button"
                        class="btn-confirm"
                        :class="{ danger: props.danger !== false }"
                        @click="emit('confirm')"
                    >
                        {{ props.confirmLabel ?? "Delete" }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<style scoped>
.confirm-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1100;
}

.confirm-dialog {
    background: #fff;
    border-radius: 12px;
    padding: 24px 28px;
    width: 340px;
    max-width: calc(100vw - 40px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.confirm-title {
    margin: 0;
    font-size: 1.05em;
}

.confirm-message {
    margin: 0;
    font-size: 0.9em;
    color: #555;
    line-height: 1.5;
}

.confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 4px;
}

.btn-secondary {
    background: transparent;
    border-color: #ccc;
    color: #333;
}

.btn-confirm {
    background: #396cd8;
    color: #fff;
    border-color: #396cd8;
}

.btn-confirm.danger {
    background: #d84646;
    border-color: #d84646;
}

@media (prefers-color-scheme: dark) {
    .confirm-dialog {
        background: #1e1e1e;
        color: #f6f6f6;
    }

    .confirm-message {
        color: #aaa;
    }

    .btn-secondary {
        color: #ccc;
        border-color: #555;
    }
}
</style>
