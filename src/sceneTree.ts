import type { SceneGroup } from "./types";

/**
 * A group's direct child in display order — either a scene button or a
 * sub-group. Scenes and sub-groups share one ordered list so a sub-group can
 * sit between two scenes; `SceneGroup` still stores them in `buttonIds` and
 * `children`, with `order` deciding how they interleave.
 */
export type SceneItem =
    { kind: "button"; id: string } | { kind: "group"; id: string; group: SceneGroup };

/**
 * Direct items of a group, in display order.
 *
 * `order` is treated as a hint rather than the truth: ids it lists that no
 * longer exist are skipped, and anything present but unlisted is appended
 * (scenes first, then sub-groups). That makes the field safe to be absent,
 * stale, or partial — which is what lets old profiles and old .dndj archives
 * render unchanged.
 */
export function groupItems(g: SceneGroup): SceneItem[] {
    const buttonIds = g.buttonIds ?? [];
    const children = g.children ?? [];
    const byId = new Map<string, SceneItem>();
    for (const id of buttonIds) byId.set(id, { kind: "button", id });
    for (const child of children) byId.set(child.id, { kind: "group", id: child.id, group: child });

    const items: SceneItem[] = [];
    const taken = new Set<string>();
    for (const id of g.order ?? []) {
        const item = byId.get(id);
        if (item && !taken.has(id)) {
            items.push(item);
            taken.add(id);
        }
    }
    for (const id of buttonIds)
        if (!taken.has(id)) {
            items.push(byId.get(id)!);
            taken.add(id);
        }
    for (const child of children)
        if (!taken.has(child.id)) {
            items.push(byId.get(child.id)!);
            taken.add(child.id);
        }
    return items;
}

/** Rebuild a group from an item list, keeping the three views consistent. */
export function withItems(g: SceneGroup, items: SceneItem[]): SceneGroup {
    return {
        ...g,
        buttonIds: items.filter((i) => i.kind === "button").map((i) => i.id),
        children: items.flatMap((i) => (i.kind === "group" ? [i.group] : [])),
        order: items.map((i) => i.id),
    };
}
