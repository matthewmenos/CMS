import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import type { Comment, CommunityEvent, NotificationItem, PrayerRequest, Profile, SearchResult, Story, User } from "../types";

export function useCommunity(user: User | null, active: string, page: string) {
  const [stories, setStories] = useState<Story[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileUsername, setProfileUsername] = useState("");
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [prayerRequests, setPrayerRequests] = useState<PrayerRequest[]>([]);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentPostId, setCommentPostId] = useState<number | null>(null);
  const [commentText, setCommentText] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || (active !== "stories" && page !== "/")) return;
    request<Story[]>("/api/stories").then((result) => setStories(result.data ?? [])).catch((cause: Error) => setError(cause.message));
  }, [active, page, user]);

  useEffect(() => {
    if (!user) return;
    request<NotificationItem[]>("/api/notifications").then((result) => setUnreadNotificationCount(result.unread_count ?? 0)).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (!user || active !== "profile") return;
    request<Profile>(`/api/profile/${encodeURIComponent(profileUsername || user.username)}`).then((result) => setProfile(result.data ?? null)).catch((cause: Error) => setError(cause.message));
  }, [active, profileUsername, user]);

  useEffect(() => {
    if (!user) return;
    if (page.startsWith("/profile/")) setProfileUsername(decodeURIComponent(page.slice("/profile/".length)));
    else if (active === "profile") setProfileUsername(user.username);
  }, [active, page, user]);

  useEffect(() => {
    if (!user || active !== "events") return;
    request<CommunityEvent[]>("/api/events").then((result) => setEvents(result.data ?? [])).catch((cause: Error) => setError(cause.message));
  }, [active, user]);

  useEffect(() => {
    if (!user || active !== "praise") return;
    request<PrayerRequest[]>("/api/prayer-requests").then((result) => setPrayerRequests(result.data ?? [])).catch((cause: Error) => setError(cause.message));
  }, [active, user]);

  async function searchCommunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const result = await request<SearchResult[]>(`/api/search?q=${encodeURIComponent(searchTerm)}`);
      setSearchResults(result.data ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search failed.");
    }
  }

  async function openComments(postId: number) {
    try {
      const result = await request<Comment[]>(`/api/posts/${postId}/comments`);
      setComments(result.data ?? []);
      setCommentPostId(postId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load comments.");
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (commentPostId === null || !commentText.trim()) return;
    try {
      const result = await request<Comment>(`/api/posts/${commentPostId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: commentText }),
      });
      if (result.data) setComments((previous) => [...previous, result.data!]);
      setCommentText("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add comment.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<Partial<Profile>>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({ display_name: form.get("display_name"), bio: form.get("bio") }),
      });
      if (result.data && profile) setProfile({ ...profile, ...result.data });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your profile.");
    }
  }

  async function followProfile() {
    if (!profile) return;
    try {
      const result = await request<{ following: boolean }>(`/api/profile/${encodeURIComponent(profile.username)}/follow`, { method: "POST" });
      if (result.data) setProfile({ ...profile, is_following: result.data.following, follower_count: profile.follower_count + (result.data.following ? 1 : -1) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update follow status.");
    }
  }

  async function submitPrayerRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<PrayerRequest>("/api/prayer-requests", {
        method: "POST",
        body: JSON.stringify({ title: form.get("title"), body: form.get("body"), is_public: form.get("is_public") === "on" }),
      });
      if (result.data) setPrayerRequests((previous) => [result.data!, ...previous]);
      event.currentTarget.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit prayer request.");
    }
  }

  async function rsvpToEvent(eventId: number) {
    try {
      await request(`/api/events/${eventId}/rsvp`, { method: "POST", body: JSON.stringify({ status: "going" }) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your RSVP.");
    }
  }

  async function loadNotifications() {
    try {
      const result = await request<NotificationItem[]>("/api/notifications");
      setNotifications(result.data ?? []);
      setUnreadNotificationCount(result.unread_count ?? 0);
      setNotificationsOpen((open) => !open);
      if (!notificationsOpen) {
        await request("/api/notifications/read", { method: "POST" });
        setUnreadNotificationCount(0);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load notifications.");
    }
  }

  return {
    stories, setStories, profile, setProfile, profileUsername, setProfileUsername,
    events, setEvents, prayerRequests, setPrayerRequests, searchResults, searchTerm,
    setSearchTerm, comments, setComments, commentPostId, setCommentPostId, commentText,
    setCommentText, notifications, unreadNotificationCount, notificationsOpen,
    setNotificationsOpen, setUnreadNotificationCount, error, setError, searchCommunity, openComments,
    submitComment, saveProfile, followProfile, submitPrayerRequest, rsvpToEvent, loadNotifications,
  };
}
