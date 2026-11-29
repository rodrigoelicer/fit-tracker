/** Archivos del respaldo: guardarlo/compartirlo y elegirlo para restaurar. */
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

/** Deja elegir un archivo y lo valida. null si se cancela; lanza Error si no es un respaldo. */
export async function pickBackup(): Promise<BackupFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const text = asset.file ? await asset.file.text() : await new File(asset.uri).text();
  return parseBackup(text);
}
