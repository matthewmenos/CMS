import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";

type Announcement = { id: number; title: string; body: string; pinned: number; created_at: string };
type Sermon = { id: number; title: string; speaker: string; series: string; scripture: string; description: string; media_url: string; audio_url: string; thumbnail_url: string; preached_at: string };

export function CommunityResourcesPage({ mode, userRole }: { mode: "announcements" | "sermons"; userRole: string }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [sermons, setSermons] = useState<Sermon[]>([]);
  const [error, setError] = useState("");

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
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<Sermon>("/api/sermons", { method: "POST", body: JSON.stringify({ title: form.get("title"), speaker: form.get("speaker"), series: form.get("series"), scripture: form.get("scripture"), description: form.get("description"), preached_at: form.get("preached_at") }) });
      if (result.data) setSermons((items) => [result.data!, ...items]);
      event.currentTarget.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not publish sermon."); }
  }

  if (mode === "sermons") return (
    <section className="resources-layout">
      {error && <p className="error" role="alert">{error}</p>}
      {["admin", "moderator"].includes(userRole) && <form className="resource-compose" onSubmit={createSermon}><p className="eyebrow">ADD SERMON</p><label>Title<input name="title" required /></label><div className="resource-form-grid"><label>Speaker<input name="speaker" /></label><label>Series<input name="series" /></label></div><label>Scripture<input name="scripture" /></label><label>Preached on<input name="preached_at" type="datetime-local" /></label><label>Description<textarea name="description" rows={3} /></label><button className="primary-button">Publish sermon</button></form>}
      <div className="resource-list">{sermons.map((sermon) => <article className="resource-card" key={sermon.id}>{sermon.thumbnail_url && <img src={sermon.thumbnail_url} alt="" />}<div><p className="eyebrow">{sermon.series || "Sermon"}</p><h2>{sermon.title}</h2>{sermon.speaker && <strong>{sermon.speaker}</strong>}<p>{sermon.description}</p>{sermon.scripture && <small>{sermon.scripture}</small>}</div></article>)}</div>
      {sermons.length === 0 && <div className="empty-state"><h2>Sermon library</h2><p>Published sermons will appear here.</p></div>}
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
