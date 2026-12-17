import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import { uploadMediaFile } from "../media-upload";

type Announcement = { id: number; title: string; body: string; pinned: number; created_at: string };
type Sermon = { id: number; title: string; speaker: string; series: string; scripture: string; description: string; media_url: string; audio_url: string; thumbnail_url: string; preached_at: string | null };

export function CommunityResourcesPage({ mode, userRole }: { mode: "announcements" | "sermons"; userRole: string }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [sermons, setSermons] = useState<Sermon[]>([]);
  const [error, setError] = useState("");
  const [uploadingSermon, setUploadingSermon] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);

  useEffect(() => {
    const path = mode === "announcements" ? "/api/announcements" : "/api/sermons";
    request<Announcement[] | Sermon[]>(path).then((result) => {
      if (mode === "announcements") setAnnouncements((result.data as Announcement[]) ?? []);
      else setSermons((result.data as Sermon[]) ?? []);
    }).catch((cause: Error) => setError(cause.message));
  }, [mode]);

  async function createAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<Announcement>("/api/announcements", { method: "POST", body: JSON.stringify({ title: form.get("title"), body: form.get("body"), pinned: form.get("pinned") === "on" }) });
      if (result.data) setAnnouncements((items) => [result.data!, ...items]);
      event.currentTarget.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not publish announcement."); }
  }

  async function createSermon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const audio = form.get("audio");
    if (!(audio instanceof File) || !audio.size) {
      setError("Choose an audio file for the podcast episode.");
      return;
    }
    setUploadingSermon(true);
    setUploadPercent(0);
    setError("");
    try {
      const audioKey = await uploadMediaFile(audio, setUploadPercent, 100 * 1024 * 1024);
      const result = await request<Sermon>("/api/sermons", {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          speaker: form.get("speaker"),
          series: form.get("series"),
          scripture: form.get("scripture"),
          description: form.get("description"),
          preached_at: form.get("preached_at"),
          audio_key: audioKey,
        }),
      });
      if (result.data) setSermons((items) => [result.data!, ...items]);
      formElement.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not publish sermon."); }
    finally {
      setUploadingSermon(false);
      setUploadPercent(null);
    }
  }

  if (mode === "sermons") return (
    <section className="resources-layout">
      {error && <p className="error" role="alert">{error}</p>}
      {["admin", "moderator"].includes(userRole) && <form className="podcast-upload" onSubmit={createSermon}>
        <p className="eyebrow">PUBLISH A PODCAST EPISODE</p>
        <label>Episode title<input name="title" required maxLength={160} /></label>
        <div className="resource-form-grid"><label>Speaker<input name="speaker" maxLength={160} /></label><label>Series<input name="series" maxLength={160} /></label></div>
        <label>Scripture<input name="scripture" maxLength={160} /></label>
        <label>Recorded on<input name="preached_at" type="datetime-local" /></label>
        <label>Description<textarea name="description" rows={3} maxLength={5000} /></label>
        <label>Audio file<input name="audio" type="file" accept="audio/mpeg,audio/mp4" required /></label>
        {uploadPercent !== null && <div className="podcast-upload-progress"><progress max={100} value={uploadPercent} /><span>{uploadPercent}%</span></div>}
        <button className="primary-button" disabled={uploadingSermon}>{uploadingSermon ? "Uploading episode…" : "Publish episode"}</button>
      </form>}
      {sermons.length
        ? <div className="podcast-list">{sermons.map((sermon) => <article className="podcast-card" key={sermon.id}>
          <div className="podcast-cover">{sermon.thumbnail_url ? <img src={sermon.thumbnail_url} alt="" /> : <span aria-hidden="true">♫</span>}</div>
          <div className="podcast-copy">
            <p className="eyebrow">{sermon.series || "Sermon podcast"}</p>
            <h2>{sermon.title}</h2>
            <div className="podcast-meta">{sermon.speaker && <span>{sermon.speaker}</span>}{sermon.preached_at && <time dateTime={sermon.preached_at}>{new Date(sermon.preached_at).toLocaleDateString()}</time>}{sermon.scripture && <span>{sermon.scripture}</span>}</div>
            {sermon.description && <p>{sermon.description}</p>}
            {sermon.audio_url ? <audio controls preload="metadata" src={sermon.audio_url}>Your browser does not support audio playback.</audio> : <p className="error">Audio is not available for this episode.</p>}
          </div>
        </article>)}</div>
        : <div className="empty-state"><h2>Sermon podcasts</h2><p>Listen to sermons and teaching from your church.</p></div>}
    </section>
  );

  return (
    <section className="resources-layout">
      {error && <p className="error" role="alert">{error}</p>}
      {["admin", "moderator"].includes(userRole) && <form className="resource-compose" onSubmit={createAnnouncement}><p className="eyebrow">NEW ANNOUNCEMENT</p><label>Title<input name="title" required maxLength={160} /></label><label>Message<textarea name="body" required rows={4} maxLength={5000} /></label><label className="checkbox-label"><input name="pinned" type="checkbox" /> Pin this announcement</label><button className="primary-button">Publish announcement</button></form>}
      <div className="resource-list">{announcements.map((item) => <article className="announcement-card" key={item.id}>{item.pinned === 1 && <span className="pinned-label">Pinned</span>}<p className="eyebrow">{new Date(item.created_at).toLocaleString()}</p><h2>{item.title}</h2><p>{item.body}</p></article>)}</div>
      {announcements.length === 0 && <div className="empty-state"><h2>Announcements</h2><p>Church updates will appear here.</p></div>}
    </section>
  );
}
