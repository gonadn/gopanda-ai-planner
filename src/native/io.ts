import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { UPLOAD_QUEUE_KEY } from "../config";
import type { UploadItem, UploadStorage, UploadTransport } from "../upload/queue";

/**
 * Device I/O behind the pure upload queue and capture submit flow: PUT a file to an Azure SAS URL (binary body,
 * background session on iOS so a large video keeps going when the app is backgrounded), temp files, queue storage.
 */
export const putFile: UploadTransport = async (url, fileUri, headers) => {
  const result = await FileSystem.uploadAsync(url, fileUri, {
    httpMethod: "PUT",
    headers,
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
  });
  return result.status;
};

export async function fileSize(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists && !info.isDirectory ? info.size : 0;
}

export async function writeTemp(name: string, text: string): Promise<{ uri: string; bytes: number }> {
  const uri = `${FileSystem.cacheDirectory ?? ""}${Date.now()}-${name}`;
  await FileSystem.writeAsStringAsync(uri, text);
  return { uri, bytes: await fileSize(uri) };
}

export const queueStorage: UploadStorage = {
  async load(): Promise<UploadItem[]> {
    const raw = await AsyncStorage.getItem(UPLOAD_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UploadItem[]) : [];
  },
  async save(items: UploadItem[]): Promise<void> {
    await AsyncStorage.setItem(UPLOAD_QUEUE_KEY, JSON.stringify(items));
  },
};
