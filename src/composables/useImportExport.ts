import { invoke } from '@tauri-apps/api/core';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';
import type { LinkButton, MusicButton, SceneGroup } from '../types';

interface ExportData {
  buttons: LinkButton[];
  musicButtons: MusicButton[];
  sceneGroups?: SceneGroup[];
}

function buildExportFilename(profileName: string): string {
  const slug = profileName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${slug}-${date}.dndj`;
}

export function useImportExport(
  buttons: { value: LinkButton[] },
  musicButtons: { value: MusicButton[] },
  sceneGroups: { value: SceneGroup[] },
  saveActiveButtons: (btns: LinkButton[]) => Promise<void>,
  saveActiveMusicButtons: (btns: MusicButton[]) => Promise<void>,
  saveActiveSceneGroups: (groups: SceneGroup[]) => Promise<void>,
  activeProfileName: { value: string },
) {
  async function exportProfile() {
    const path = await dialogSave({
      title: 'Export profile',
      defaultPath: buildExportFilename(activeProfileName.value || 'profile'),
      filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
    });
    if (!path) return;
    const data: ExportData = {
      buttons: buttons.value,
      musicButtons: musicButtons.value,
      sceneGroups: sceneGroups.value,
    };
    try {
      await invoke('export_zip', { destPath: path, buttonsJson: JSON.stringify(data) });
    } catch (e) {
      console.error('Export failed:', e);
      alert('Export failed: ' + e);
    }
  }

  async function importProfile() {
    const path = await dialogOpen({
      title: 'Import into profile',
      multiple: false,
      filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
    });
    if (!path) return;
    try {
      const result = await invoke<{ buttons: LinkButton[]; musicButtons: MusicButton[]; sceneGroups?: SceneGroup[] }>(
        'import_zip',
        { srcPath: path as string },
      );

      const btnMap = new Map(buttons.value.map((b) => [b.id, b]));
      for (const b of result.buttons) {
        if (b.id && typeof b.label === 'string') btnMap.set(b.id, b);
      }
      await saveActiveButtons([...btnMap.values()]);

      const musicMap = new Map(musicButtons.value.map((b) => [b.id, b]));
      for (const b of result.musicButtons) {
        if (b.id && typeof b.label === 'string' && typeof b.youtubeUrl === 'string') {
          musicMap.set(b.id, b);
        }
      }
      await saveActiveMusicButtons([...musicMap.values()]);

      // Merge scene groups (recursively by id)
      if (result.sceneGroups && result.sceneGroups.length > 0) {
        function mergeGroupTree(existing: SceneGroup[], incoming: SceneGroup[]): SceneGroup[] {
          const map = new Map(existing.map((g) => [g.id, g]));
          for (const g of incoming) {
            if (g.id && typeof g.name === 'string') {
              const ex = map.get(g.id);
              const children = mergeGroupTree(ex?.children ?? [], g.children ?? []);
              map.set(g.id, { ...g, children });
            }
          }
          return [...map.values()];
        }
        await saveActiveSceneGroups(mergeGroupTree(sceneGroups.value, result.sceneGroups));
      } else {
        // Imported archive has no groups → create a new "Imported" group with all imported buttons
        const importedIds = result.buttons.map((b) => b.id);
        if (importedIds.length > 0) {
          const newGroup: SceneGroup = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2),
            name: 'Imported',
            collapsed: false,
            buttonIds: importedIds,
            children: [],
          };
          await saveActiveSceneGroups([...sceneGroups.value, newGroup]);
        }
      }
    } catch (e) {
      console.error('Import failed:', e);
      alert('Import failed: ' + e);
    }
  }

  return { exportProfile, importProfile };
}
