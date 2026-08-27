import { inject, provide, ref } from "vue";
import type { InjectionKey, Ref } from "vue";

export type EditModeContext = {
    editMode: Ref<boolean>;
    toggleEditMode: () => void;
};

export const editModeKey = Symbol("editMode") as InjectionKey<EditModeContext>;

export function provideEditMode(): EditModeContext {
    const editMode = ref(false);
    function toggleEditMode() {
        editMode.value = !editMode.value;
    }
    const ctx: EditModeContext = { editMode, toggleEditMode };
    provide(editModeKey, ctx);
    return ctx;
}

export function injectEditMode(): EditModeContext {
    const ctx = inject(editModeKey);
    if (!ctx) throw new Error("editMode not provided");
    return ctx;
}
