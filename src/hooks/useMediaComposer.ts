import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import type { Post, Story } from "../types";

export function useMediaComposer(navigate: (path: string, section?: string) => void) {
  const [caption, setCaption] = useState("");
  const [selectedMedia, setSelectedMedia] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState("");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [givingAmount, setGivingAmount] = useState("");
  const [givingReceipt, setGivingReceipt] = useState<{ amount: number; reference: string } | null>(null);

  useEffect(() => () => {
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
  }, [mediaPreviewUrl]);

  function chooseMedia(file?: File) {
    if (!file) return;
    setSelectedMedia(file);
    setMediaPreviewUrl(URL.createObjectURL(file));
  }

  async function uploadMedia(file: File, onProgress: (progress: number) => void): Promise<string> {
    const maxBytes = file.type.startsWith("image/") ? 10 * 1024 * 1024 : 500 * 1024 * 1024;
    if (!file.size || file.size > maxBytes) throw new Error(`Choose a file smaller than ${file.type.startsWith("image/") ? "10 MB" : "500 MB"}.`);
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

  async function submitPost(event: FormEvent<HTMLFormElement>, story = false) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formFile = form.get("media");
    const file = selectedMedia ?? (formFile instanceof File && formFile.size > 0 ? formFile : null);
    if (!file) {
      setError("Choose a photo or video to upload.");
      return;
    }
    setBusy(true);
    setUploadPercent(0);
    setError("");
    try {
      const mediaKey = await uploadMedia(file, setUploadPercent);
      if (story) {
        const result = await request<Story>("/api/stories", {
          method: "POST",
          body: JSON.stringify({ media_key: mediaKey, media_type: file.type.startsWith("video/") ? "video" : "image", caption }),
        });
        if (!result.data) throw new Error("The story could not be published.");
        navigate("/stories", "stories");
      } else {
        const mediaType = String(form.get("media_type") || (file.type.startsWith("video/") ? "video" : "image"));
        const result = await request<Post>("/api/posts", {
          method: "POST",
          body: JSON.stringify({ media_key: mediaKey, media_type: mediaType, caption, location: form.get("location") }),
        });
        if (!result.data) throw new Error("The post could not be published.");
        navigate("/", "feed");
      }
      setCaption("");
      setSelectedMedia(null);
      setMediaPreviewUrl("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The post could not be published.");
    } finally {
      setBusy(false);
      setUploadPercent(null);
    }
  }

  async function submitGiving(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const amount = Number(form.get("amount"));
      const result = await request<{ reference: string; status: string; checkout_url?: string }>("/api/give/payment", {
        method: "POST",
        body: JSON.stringify({ amount, category: form.get("category") }),
      });
      if (result.data?.checkout_url) {
        window.location.assign(result.data.checkout_url);
        return;
      }
      if (result.data) setGivingReceipt({ amount, reference: result.data.reference });
      setGivingAmount("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Giving could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  return { caption, setCaption, selectedMedia, setSelectedMedia, mediaPreviewUrl, setMediaPreviewUrl, uploadPercent, busy, error, setError, givingAmount, setGivingAmount, givingReceipt, setGivingReceipt, chooseMedia, submitPost, submitGiving };
}
