import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { showNotesLoader, hideNotesLoader } from '../../ui/NotesLoader.js';
import { parseBackup, serializeBackup } from './model.js';

export async function exportNotes(data) {
  try {
    const text = serializeBackup(data);
    const defaultPath = 'bcc-notes-' + new Date().toISOString().slice(0, 10) + '.bccnotes';
    if (!window.__TAURI_INTERNALS__) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.download = defaultPath;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      return true;
    }
    const path = await save({ defaultPath, filters: [{ name: 'BCC Notes', extensions: ['bccnotes'] }] });
    if (!path) return false;
    showNotesLoader('EXPORT EN COURS…');
    await writeTextFile(path, text);
    return true;
  } catch (error) {
    hideNotesLoader(false);
    alert('Échec de l’export — ' + (error.message || error));
    return false;
  } finally {
    hideNotesLoader();
  }
}

export function importNotes(onSuccess, onError) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.bccnotes';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    showNotesLoader('IMPORT EN COURS…');
    try {
      onSuccess(parseBackup(await file.text()));
    } catch (error) {
      hideNotesLoader(false);
      onError(error.message);
    } finally {
      hideNotesLoader();
    }
  });
  input.click();
}
