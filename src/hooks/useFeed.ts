import { useEffect, useState } from "react";
import { request } from "../api";
import type { Post, User } from "../types";

export function useFeed(user: User | null, active: string, page: string) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [feedCursor, setFeedCursor] = useState<number | null>(null);
  const [reelsCursor, setReelsCursor] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || page !== "/") return;
    request<Post[]>("/api/feed?cursor=0")
      .then((result) => {
        setPosts(result.data ?? []);
        setFeedCursor(result.next_cursor ?? null);
      })
      .catch((cause: Error) => setError(cause.message));
  }, [page, user]);

  useEffect(() => {
    if (!user || active !== "reels") return;
    request<Post[]>("/api/feed?cursor=0")
      .then((result) => {
        setPosts((result.data ?? []).filter((post) => post.media_type === "video" || post.media_type === "reel"));
        setReelsCursor(result.next_cursor ?? null);
      })
      .catch((cause: Error) => setError(cause.message));
  }, [active, user]);

  async function loadMorePosts() {
    const cursor = active === "reels" ? reelsCursor : feedCursor;
    if (cursor === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await request<Post[]>(`/api/feed?cursor=${cursor}`);
      const fetched = result.data ?? [];
      setPosts((previous) => [...previous, ...(active === "reels"
        ? fetched.filter((post) => post.media_type === "video" || post.media_type === "reel")
        : fetched)]);
      if (active === "reels") setReelsCursor(result.next_cursor ?? null);
      else setFeedCursor(result.next_cursor ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load more posts.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function toggleLike(post: Post) {
    try {
      await request(`/api/posts/${post.id}/like`, { method: "POST" });
      setPosts((previous) => previous.map((item) => item.id === post.id
        ? { ...item, liked: !item.liked, like_count: item.like_count + (item.liked ? -1 : 1) }
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the like.");
    }
  }

  return { posts, setPosts, feedCursor, reelsCursor, loadingMore, error, setError, loadMorePosts, toggleLike };
}
