import { invoke } from '@tauri-apps/api/core';
import { save as dialogSave, open as dialogOpen } from '@tauri-apps/plugin-dialog';
import type { LinkButton, MusicButton } from '../types';

interface ExportData {
  buttons: LinkButton[];
  musicButtons: MusicButton[];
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
  saveActiveButtons: (btns: LinkButton[]) => Promise<void>,
  saveActiveMusicButtons: (btns: MusicButton[]) => Promise<void>,
  activeProfileName: { value: string },
) {
  async function exportProfile() {
    const path = await dialogSave({
      title: 'Export profile',
      defaultPath: buildExportFilename(activeProfileName.value || 'profile'),
      filters: [{ name: 'DnDj archive', extensions: ['dndj'] }],
    });
    if (!path) return;
    const data: ExportData = { buttons: buttons.value, musicButtons: musicButtons.value };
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
      const result = await invoke<{ buttons: LinkButton[]; musicButtons: MusicButton[] }>(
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
    } catch (e) {
      console.error('Import failed:', e);
      alert('Import failed: ' + e);
    }
  }

  return { exportProfile, importProfile };
}
