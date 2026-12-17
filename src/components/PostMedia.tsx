import { useEffect, useRef } from "react";
import type { Post } from "../types";

export function PostMedia({ post, isReel }: { post: Post; isReel: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!isReel || !video || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void video.play().catch(() => undefined);
      else {
        video.pause();
        video.currentTime = 0;
      }
    }, { threshold: 0.75 });
    observer.observe(video);
    return () => observer.disconnect();
  }, [isReel]);

  if (post.media_type === "video" || post.media_type === "reel") {
    return <video ref={videoRef} className="post-media" src={post.media_url} controls={!isReel} muted={isReel} loop={isReel} playsInline preload="metadata" />;
  }
  return <img className="post-media" src={post.media_url} alt="" />;
}
