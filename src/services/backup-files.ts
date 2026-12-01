/** Archivos: guardar o compartir el respaldo, y elegir un archivo para restaurar o importar. */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { type BackupFile, exportBackup, parseBackup } from '@/db/backup';
import type { Db } from '@/db/database';
import { toIsoDate } from '@/domain/dates';

/**
 * Escribe el respaldo en la carpeta de caché y abre el menú de compartir de Android (ahí puede
 * guardarlo en Drive). Lanza un Error con mensaje en español si no se pudo.
 */
export async function shareBackup(db: Db): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Compartir archivos no está disponible en este dispositivo.');
  }
  const now = new Date();
  const backup = await exportBackup(db, now);
  const file = new File(Paths.cache, `fit-tracker-respaldo-${toIsoDate(now)}.json`);
  file.create({ overwrite: true });
  await file.write(JSON.stringify(backup));
  await Sharing.shareAsync(file.uri, {
    dialogTitle: 'Guardar respaldo',
    mimeType: 'application/json',
  });
}

/**
 * Lee como texto el archivo que devolvió el selector. Se intenta primero con la API de archivos y,
 * si Android niega la lectura (pasa en Expo Go, que solo deja leer las carpetas propias de la app),
 * se lee con `fetch`, que en React Native también abre URIs `file://` y `content://`.
 */
async function readPickedText(uri: string): Promise<string> {
  try {
    return await new File(uri).text();
  } catch (fileError) {
    try {
      const response = await fetch(uri);
      return await response.text();
    } catch {
      throw fileError;
    }
  }
}

/** Deja elegir un archivo y devuelve su nombre y su texto. null si se cancela. */
export async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const text = asset.file ? await asset.file.text() : await readPickedText(asset.uri);
  return { name: asset.name, text };
}

/** Deja elegir un archivo y lo valida. null si se cancela; lanza Error si no es un respaldo. */
export async function pickBackup(): Promise<BackupFile | null> {
  const picked = await pickTextFile();
  return picked ? parseBackup(picked.text) : null;
}
