import type { FormEvent, ReactNode } from "react";
import { PostMedia } from "./PostMedia";
import type { CommunityEvent, Post, PrayerRequest, Profile, SearchResult, Story, User } from "../types";

type PageRouterProps = {
  user: User;
  active: string;
  page: string;
  posts: Post[];
  storyGroups: Story[][];
  feedCursor: number | null;
  reelsCursor: number | null;
  loadingMore: boolean;
  searchTerm: string;
  searchResults: SearchResult[];
  profile: Profile | null;
  events: CommunityEvent[];
  prayerRequests: PrayerRequest[];
  caption: string;
  selectedMedia: File | null;
  mediaPreviewUrl: string;
  uploadPercent: number | null;
  busy: boolean;
  givingAmount: string;
  givingReceipt: { amount: number; reference: string } | null;
  navigate: (path: string, section?: string) => void;
  openStoryGroup: (group: Story[]) => void;
  loadMorePosts: () => void;
  renderPost: (post: Post) => ReactNode;
  setSearchTerm: (value: string) => void;
  searchCommunity: (event: FormEvent<HTMLFormElement>) => void;
  setProfileUsername: (username: string) => void;
  saveProfile: (event: FormEvent<HTMLFormElement>) => void;
  followProfile: () => void;
  rsvpToEvent: (eventId: number) => void;
  submitPrayerRequest: (event: FormEvent<HTMLFormElement>) => void;
  submitPost: (event: FormEvent<HTMLFormElement>, story?: boolean) => void;
  chooseMedia: (file?: File) => void;
  setSelectedMedia: (file: File | null) => void;
  setMediaPreviewUrl: (url: string) => void;
  setCaption: (value: string) => void;
  submitGiving: (event: FormEvent<HTMLFormElement>) => void;
  setGivingAmount: (value: string) => void;
  setGivingReceipt: (receipt: { amount: number; reference: string } | null) => void;
  messages: ReactNode;
  admin: ReactNode;
};

export function PageRouter(props: PageRouterProps) {
  if (props.active === "feed" && props.page === "/") {
    return (
      <section className="feed-layout">
        <div className="feed-column">
          <div className="story-strip" aria-label="Community stories">
            <button className="story-chip story-chip-add" onClick={() => props.navigate("/create/story")}><span className="story-avatar">＋</span><span>Your story</span></button>
            {props.storyGroups.map((group) => <button className="story-chip" key={group[0].member_id} onClick={() => props.openStoryGroup(group)}><span className="story-avatar">{(group[0].display_name || "?").slice(0, 1).toUpperCase()}</span><span>{group[0].display_name}</span></button>)}
          </div>
          <form className="composer feed-search" onSubmit={props.searchCommunity}>
            <span className="feed-search-icon" aria-hidden="true">⌕</span>
            <input aria-label="Search your community" placeholder="Search people, posts, or events" value={props.searchTerm} onChange={(event) => props.setSearchTerm(event.target.value)} />
            <button type="submit" className="secondary-button">Explore</button>
          </form>
          {props.posts.length === 0 ? <div className="empty-state"><span>✦</span><h2>Your community feed</h2><p>Share a moment or check back soon for updates from your church.</p></div> : props.posts.map(props.renderPost)}
          {props.feedCursor !== null && <button className="secondary-button load-more-button" disabled={props.loadingMore} onClick={props.loadMorePosts}>{props.loadingMore ? "Loading…" : "Load more posts"}</button>}
        </div>
        <aside className="community-panel"><p className="eyebrow">YOUR COMMUNITY</p><h2>Faith is better together.</h2><p>Stay connected with your church family and be part of what is happening.</p><button className="secondary-button" onClick={() => props.navigate("/explore", "explore")}>Explore community</button></aside>
      </section>
    );
  }

  if (props.active === "admin") return props.admin;

  if (props.active === "stories") {
    return (
      <section className="feed-column">
        <button className="composer" onClick={() => props.navigate("/create/story")}><span className="avatar">＋</span><span>Share a story with your community…</span></button>
        {props.storyGroups.length === 0
          ? <div className="empty-state"><span>✦</span><h2>Your stories</h2><p>Stories from your church community will appear here.</p></div>
          : <div className="story-grid">{props.storyGroups.map((group) => <button className="story-tile" key={group[0].member_id} onClick={() => props.openStoryGroup(group)}><span className="story-avatar">{(group[0].display_name || "?").slice(0, 1).toUpperCase()}</span><strong>{group[0].display_name}</strong><small>{group.length} {group.length === 1 ? "story" : "stories"}</small></button>)}</div>}
      </section>
    );
  }

  if (props.active === "explore") {
    return (
      <section className="feed-column">
        <form className="composer search-form" onSubmit={props.searchCommunity}><input aria-label="Search community" placeholder="Search people, posts, or events" value={props.searchTerm} onChange={(event) => props.setSearchTerm(event.target.value)} /><button className="primary-button">Search</button></form>
        <div className="admin-list">{props.searchResults.map((item, index) => (
          <article className="admin-row" key={`${item.type}-${item.id ?? item.username ?? index}`} onClick={() => {
            if (item.type === "member" && item.username) {
              props.setProfileUsername(item.username);
              props.navigate(`/profile/${encodeURIComponent(item.username)}`, "profile");
            }
          }}>
            <div><strong>{item.type === "member" ? item.display_name : item.type === "event" ? item.title : item.caption}</strong><small>{item.type === "member" ? `@${item.username}` : item.type}</small></div>
          </article>
        ))}</div>
      </section>
    );
  }

  if (props.active === "reels") {
    return <section className="feed-column">{props.posts.length ? props.posts.map(props.renderPost) : <div className="empty-state"><span>▶</span><h2>Reels</h2><p>Video posts from your community will appear here.</p></div>}{props.reelsCursor !== null && <button className="secondary-button load-more-button" disabled={props.loadingMore} onClick={props.loadMorePosts}>{props.loadingMore ? "Loading…" : "Load more videos"}</button>}</section>;
  }

  if (props.active === "profile") {
    return (
      <section className="feed-column">
        {props.page === "/profile" && <section className="profile-more">
          <div><p className="eyebrow">YOUR CHURCH</p><h2>More</h2></div>
          <div className="profile-more-grid">
            <button type="button" onClick={() => props.navigate("/give", "give")}><span aria-hidden="true">♡</span><strong>Give</strong><small>Support your church</small></button>
            <button type="button" onClick={() => props.navigate("/events", "events")}><span aria-hidden="true">▦</span><strong>Events</strong><small>What's happening</small></button>
            <button type="button" onClick={() => props.navigate("/praise", "praise")}><span aria-hidden="true">✦</span><strong>Prayer requests</strong><small>Share and pray together</small></button>
            {["admin", "moderator"].includes(props.user.role) && <button type="button" onClick={() => props.navigate("/admin", "admin")}><span aria-hidden="true">⚙</span><strong>Administration</strong><small>Manage your church</small></button>}
          </div>
        </section>}
        {props.profile && <div className="profile-card"><span className="avatar profile-avatar">{props.profile.display_name.slice(0, 1).toUpperCase()}</span><h2>{props.profile.display_name}</h2><p>@{props.profile.username}</p><p>{props.profile.bio || "Add a short bio to tell your community about yourself."}</p><div className="profile-counts"><span><strong>{props.profile.post_count}</strong> posts</span><span><strong>{props.profile.follower_count}</strong> followers</span><span><strong>{props.profile.following_count}</strong> following</span></div>{!props.profile.is_own && <button className="primary-button" onClick={props.followProfile}>{props.profile.is_following ? "Following" : "Follow"}</button>}</div>}
        {props.profile?.is_own && <form key={`profile-${props.profile.username}`} className="auth-card" onSubmit={props.saveProfile}><p className="eyebrow">YOUR PROFILE</p><label>Display name<input name="display_name" required maxLength={80} defaultValue={props.profile.display_name} /></label><label>Bio<textarea name="bio" maxLength={500} rows={3} defaultValue={props.profile.bio} /></label><button className="primary-button">Save profile</button></form>}
        {props.profile?.posts.map((post) => <article className="post-card" key={post.id}>{post.media_url && <PostMedia post={post} isReel={false} />}<div className="post-body"><p>{post.caption}</p></div></article>)}
      </section>
    );
  }

  if (props.active === "events") {
    return (
      <section className="feed-column">{props.events.length ? props.events.map((event) => <article className="post-card event-card" key={event.id}>
        {event.banner_url && <img className="post-media" src={event.banner_url} alt="" />}
        <div className="post-body"><p className="eyebrow">{new Date(event.starts_at).toLocaleString()}</p><h2>{event.title}</h2><p>{event.description}</p><p>{event.location}</p><button className="primary-button" onClick={() => props.rsvpToEvent(event.id)}>I'm going</button></div>
      </article>) : <div className="empty-state"><span>✦</span><h2>Church events</h2><p>Upcoming events will appear here.</p></div>}</section>
    );
  }

  if (props.active === "praise") {
    return (
      <section className="feed-column">
        <form className="auth-card" onSubmit={props.submitPrayerRequest}><p className="eyebrow">PRAYER REQUEST</p><label>Title<input name="title" required maxLength={100} /></label><label>Details<textarea name="body" maxLength={1000} rows={3} /></label><label className="checkbox-label"><input name="is_public" type="checkbox" defaultChecked /> Share with the community</label><button className="primary-button">Submit request</button></form>
        {props.prayerRequests.map((item) => <article className="post-card prayer-card" key={item.id}><div className="post-body"><strong>{item.title}</strong><p>{item.body}</p><small>{item.display_name}</small></div></article>)}
      </section>
    );
  }

  if (props.active === "messages") return props.messages;

  if (props.page === "/create" || props.page === "/create/story") {
    return (
      <form className="auth-card media-create-form" onSubmit={(event) => props.submitPost(event, props.page.endsWith("/story"))}>
        <p className="eyebrow">{props.page.endsWith("/story") ? "NEW STORY" : "COMMUNITY POST"}</p>
        <h2>{props.page.endsWith("/story") ? "Share a story" : "Create a post"}</h2>
        {props.mediaPreviewUrl && <div className="media-preview">{props.selectedMedia?.type.startsWith("video/") ? <video src={props.mediaPreviewUrl} controls playsInline /> : <img src={props.mediaPreviewUrl} alt="Selected media preview" />}<button type="button" className="text-button" onClick={() => { props.setSelectedMedia(null); props.setMediaPreviewUrl(""); }}>Change media</button></div>}
        <label className={`media-drop-zone ${props.selectedMedia ? "has-media" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); props.chooseMedia(event.dataTransfer.files[0]); }}>
          {props.selectedMedia ? `${props.selectedMedia.name} selected` : "Drop a photo or video here, or choose a file"}
          <input name="media" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" required={!props.selectedMedia} onChange={(event) => props.chooseMedia(event.currentTarget.files?.[0])} />
        </label>
        <label>Caption<textarea value={props.caption} onChange={(event) => props.setCaption(event.target.value)} maxLength={props.page.endsWith("/story") ? 300 : 2200} rows={4} /></label>
        {!props.page.endsWith("/story") && <><label>Location<input name="location" maxLength={100} /></label><label>Post type<select key={props.selectedMedia?.type} name="media_type" defaultValue={props.selectedMedia?.type.startsWith("video/") ? "video" : "image"}><option value="image">Photo</option><option value="video">Video</option><option value="reel">Short sermon</option></select></label></>}
        {props.uploadPercent !== null && <div className="upload-progress"><progress max={100} value={props.uploadPercent} /><span>{props.uploadPercent}%</span></div>}
        <button className="primary-button" disabled={props.busy}>{props.busy ? `Uploading${props.uploadPercent === null ? "…" : ` ${props.uploadPercent}%`}` : "Publish"}</button>
      </form>
    );
  }

  if (props.active === "give") {
    return (
      <form className="auth-card" onSubmit={props.submitGiving}>
        <p className="eyebrow">SUPPORT YOUR COMMUNITY</p><h2>Give with purpose</h2>
        <div className="giving-presets" aria-label="Suggested amounts">{[10, 20, 50, 100, 200, 500].map((amount) => <button key={amount} type="button" className={props.givingAmount === String(amount) ? "selected" : ""} onClick={() => { props.setGivingAmount(String(amount)); props.setGivingReceipt(null); }}>{`GHS ${amount}`}</button>)}</div>
        <label>Amount (GHS)<input name="amount" type="number" min="0.01" step="0.01" required value={props.givingAmount} onChange={(event) => { props.setGivingAmount(event.target.value); props.setGivingReceipt(null); }} /></label>
        <label>Category<select name="category" defaultValue="tithe"><option value="tithe">Tithe</option><option value="offering">Offering</option><option value="pledge">Pledge</option><option value="special">Special</option></select></label>
        <button className="primary-button" disabled={props.busy}>{props.busy ? "Submitting…" : "Record giving"}</button>
        {props.givingReceipt && <div className="giving-receipt"><strong>Giving recorded</strong><span>GHS {props.givingReceipt.amount.toFixed(2)} · Pending confirmation</span><code>{props.givingReceipt.reference}</code></div>}
      </form>
    );
  }

  return <section className="empty-state"><h2>{props.active}</h2><p>This section is being migrated.</p></section>;
}
