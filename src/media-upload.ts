import { request } from "./api";

export async function uploadMediaFile(
  file: File,
  onProgress: (progress: number) => void,
  maxBytes = file.type.startsWith("image/") ? 10 * 1024 * 1024 : 500 * 1024 * 1024,
): Promise<string> {
  if (!file.size || file.size > maxBytes) {
    throw new Error(`Choose a file smaller than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const signed = await request<{ upload_url: string; object_key: string }>("/api/upload/presign", {
    method: "POST",
    body: JSON.stringify({ content_type: file.type, filename: file.name, file_size: file.size }),
  });
  if (!signed.data) throw new Error("The media upload could not be prepared.");
  await new Promise<void>((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.open("PUT", signed.data!.upload_url);
    upload.setRequestHeader("Content-Type", file.type);
    upload.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    upload.onload = () => upload.status >= 200 && upload.status < 300 ? resolve() : reject(new Error(`Media upload failed (${upload.status}).`));
    upload.onerror = () => reject(new Error("Network error during media upload."));
    upload.send(file);
  });
  return signed.data.object_key;
}
