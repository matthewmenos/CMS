import { useEffect, useState } from "react";
import { AppShell } from "./components/AppShell";
import { AuthPage, WelcomePage } from "./components/AuthPage";
import { AdminPage } from "./components/AdminPage";
import { BiblePage } from "./components/BiblePage";
import { CommunityResourcesPage } from "./components/CommunityResourcesPage";
import { MessagesPage } from "./components/MessagesPage";
import { PageRouter } from "./components/PageRouter";
import { PostMedia } from "./components/PostMedia";
import { useAuth } from "./hooks/useAuth";
import { useFeed } from "./hooks/useFeed";
import { useCommunity } from "./hooks/useCommunity";
import { useAdmin } from "./hooks/useAdmin";
import { useMessages } from "./hooks/useMessages";
import { useMediaComposer } from "./hooks/useMediaComposer";
import { usePush } from "./hooks/usePush";
import type { Post, Story } from "./types";

const pageTitles: Record<string, string> = {
  feed: "Home",
  bible: "Bible",
  reels: "Reels",
  messages: "Messages",
  sermons: "Sermons",
  explore: "Explore",
  profile: "Profile",
  give: "Give",
  events: "Events",
  praise: "Prayer requests",
  admin: "Administration",
  create: "Create",
};

function sectionForPath(path: string): string {
  const section = path.split("/")[1] || "feed";
  if (["feed", "bible", "reels", "messages", "sermons", "explore", "profile", "give", "events", "praise", "admin", "create", "stories", "announcements"].includes(section)) return section;
  return "feed";
}

function groupStories(stories: Story[]): Story[][] {
  const groups = new Map<number, Story[]>();
  for (const story of stories) {
    const group = groups.get(story.member_id) ?? [];
    group.push(story);
    groups.set(story.member_id, group);
  }
  return [...groups.values()];
}

export default function App() {
  const [page, setPage] = useState(() => window.location.pathname);
  const [active, setActive] = useState(() => sectionForPath(window.location.pathname));
  const [theme, setTheme] = useState<"light" | "dark">(() => window.localStorage.getItem("cop-theme") === "dark" ? "dark" : "light");
  const [storyViewer, setStoryViewer] = useState<Story[]>([]);
  const [storyIndex, setStoryIndex] = useState(0);

  function navigate(path: string, section?: string) {
    window.history.pushState({}, "", path);
    setPage(path);
    setActive(section ?? sectionForPath(path));
  }

  const auth = useAuth(navigate);
  const feed = useFeed(auth.user, active, page);
  const community = useCommunity(auth.user, active, page);
  const admin = useAdmin(auth.user, active);
  const messages = useMessages(auth.user, active);
  const composer = useMediaComposer(navigate);

  usePush(auth.user, auth.setNotice, community.setUnreadNotificationCount);

  useEffect(() => {
    const handlePopState = () => {
      setPage(window.location.pathname);
      setActive(sectionForPath(window.location.pathname));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("cop-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!storyViewer.length) return;
    const duration = storyViewer[storyIndex]?.media_type === "video" ? 15_000 : 5_000;
    const timer = window.setTimeout(() => {
      if (storyIndex + 1 < storyViewer.length) setStoryIndex(storyIndex + 1);
      else setStoryViewer([]);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [storyIndex, storyViewer]);

  if (page.startsWith("/auth/")) {
    return <AuthPage page={page} busy={auth.busy} error={auth.error} notice={auth.notice} navigate={navigate} submitAuth={(event) => void auth.submitAuth(event, page)} />;
  }

  if (!auth.user) {
    return <WelcomePage navigate={navigate} error={auth.error} />;
  }

  const title = pageTitles[active] ?? "Home";
  const storyGroups = groupStories(community.stories);

  function renderPost(post: Post) {
    return (
      <article className="post-card" key={post.id}>
        <div className="post-author"><span className="avatar">{(post.display_name || "?").slice(0, 1).toUpperCase()}</span><div><strong>{post.display_name}</strong><small>{new Date(post.created_at).toLocaleDateString()}</small></div></div>
        {post.media_url && <PostMedia post={post} isReel={active === "reels"} />}
        <div className="post-body"><p>{post.caption}</p><div className="post-actions">
          <button className="text-button" onClick={() => void feed.toggleLike(post)}>{post.liked ? "♥" : "♡"} {post.like_count} likes</button>
          <button className="text-button" onClick={() => void community.openComments(post.id)}>Comments</button>
        </div></div>
      </article>
    );
  }

  async function signOut() {
    await auth.signOut(navigate);
  }

  return (
    <AppShell
      user={auth.user}
      active={active}
      title={title}
      theme={theme}
      unreadCount={community.unreadNotificationCount}
      notificationsOpen={community.notificationsOpen}
      notifications={community.notifications}
      announcementsContent={<CommunityResourcesPage mode="announcements" userRole={auth.user.role} />}
      error={auth.error || feed.error || community.error || admin.error || messages.error || composer.error}
      notice={auth.notice || admin.notice}
      navigate={navigate}
      setTheme={setTheme}
      loadNotifications={() => void community.loadNotifications()}
      setNotificationsOpen={community.setNotificationsOpen}
      compose={() => navigate("/create", "create")}
      signOut={() => void signOut()}
    >
      {active === "bible" ? <BiblePage /> : active === "announcements" ? <CommunityResourcesPage mode="announcements" userRole={auth.user.role} /> : active === "sermons" ? <CommunityResourcesPage mode="sermons" userRole={auth.user.role} /> : <PageRouter
        user={auth.user}
        active={active}
        page={page}
        posts={feed.posts}
        storyGroups={storyGroups}
        feedCursor={feed.feedCursor}
        reelsCursor={feed.reelsCursor}
        loadingMore={feed.loadingMore}
        searchTerm={community.searchTerm}
        searchResults={community.searchResults}
        profile={community.profile}
        events={community.events}
        prayerRequests={community.prayerRequests}
        caption={composer.caption}
        selectedMedia={composer.selectedMedia}
        mediaPreviewUrl={composer.mediaPreviewUrl}
        uploadPercent={composer.uploadPercent}
        busy={composer.busy}
        givingAmount={composer.givingAmount}
        givingReceipt={composer.givingReceipt}
        navigate={navigate}
        openStoryGroup={(group) => { setStoryIndex(0); setStoryViewer(group); }}
        loadMorePosts={() => void feed.loadMorePosts()}
        renderPost={renderPost}
        setSearchTerm={community.setSearchTerm}
        searchCommunity={(event) => {
          void community.searchCommunity(event);
          navigate("/explore", "explore");
        }}
        setProfileUsername={community.setProfileUsername}
        saveProfile={community.saveProfile}
        followProfile={() => void community.followProfile()}
        rsvpToEvent={(eventId) => void community.rsvpToEvent(eventId)}
        submitPrayerRequest={community.submitPrayerRequest}
        submitPost={(event, story) => void composer.submitPost(event, story)}
        chooseMedia={composer.chooseMedia}
        setSelectedMedia={composer.setSelectedMedia}
        setMediaPreviewUrl={composer.setMediaPreviewUrl}
        setCaption={composer.setCaption}
        submitGiving={composer.submitGiving}
        setGivingAmount={composer.setGivingAmount}
        setGivingReceipt={composer.setGivingReceipt}
        messages={<MessagesPage
          user={auth.user}
          mode={messages.mode}
          setMode={messages.setMode}
          conversations={messages.conversations}
          selectedConversation={messages.selectedConversation}
          threadMessages={messages.threadMessages}
          messageRecipient={messages.messageRecipient}
          setMessageRecipient={messages.setMessageRecipient}
          messageBody={messages.messageBody}
          setMessageBody={messages.setMessageBody}
          setMessageMedia={messages.setMessageMedia}
          startConversation={messages.startConversation}
          openConversation={(conversation) => void messages.openConversation(conversation)}
          sendMessage={messages.sendMessage}
          groups={messages.groups}
          selectedGroup={messages.selectedGroup}
          groupMessages={messages.groupMessages}
          openGroup={(group) => void messages.openGroup(group)}
          sendGroupMessage={messages.sendGroupMessage}
          createGroup={messages.createGroup}
        />}
        admin={<AdminPage
          summary={admin.summary}
          tab={admin.tab}
          setTab={admin.setTab}
          members={admin.members}
          posts={admin.posts}
          giving={admin.giving}
          events={admin.events}
          checkins={admin.checkins}
          ledger={admin.ledger}
          toggleMember={admin.toggleMember}
          changeMemberRole={admin.changeMemberRole}
          removePost={admin.removePost}
          confirmGiving={admin.confirmGiving}
          createEvent={admin.createEvent}
          checkInChild={admin.checkInChild}
          checkOutChild={admin.checkOutChild}
        />}
      />}

      {storyViewer.length > 0 && (
        <div className="modal-backdrop story-backdrop" role="presentation" onClick={() => setStoryViewer([])}>
          <section className="story-viewer" role="dialog" aria-modal="true" aria-label="Community story" onClick={(event) => event.stopPropagation()}>
            <div className="story-progress">{storyViewer.map((story, index) => <span className={index < storyIndex ? "complete" : index === storyIndex ? "active" : ""} key={story.id} style={{ animationDuration: `${story.media_type === "video" ? 15 : 5}s` }}><i /></span>)}</div>
            <header className="story-viewer-header"><span className="avatar">{(storyViewer[storyIndex].display_name || "?").slice(0, 1).toUpperCase()}</span><div><strong>{storyViewer[storyIndex].display_name}</strong><small>{new Date(storyViewer[storyIndex].created_at).toLocaleString()}</small></div><button className="text-button" aria-label="Close story" onClick={() => setStoryViewer([])}>Close</button></header>
            {storyViewer[storyIndex].media_type === "video" ? <video key={storyViewer[storyIndex].id} className="story-viewer-media" src={storyViewer[storyIndex].media_url} autoPlay muted loop playsInline /> : <img className="story-viewer-media" src={storyViewer[storyIndex].media_url} alt="" />}
            {storyViewer[storyIndex].caption && <p className="story-viewer-caption">{storyViewer[storyIndex].caption}</p>}
            <button className="story-nav story-nav-prev" aria-label="Previous story" disabled={storyIndex === 0} onClick={() => setStoryIndex(storyIndex - 1)}>‹</button>
            <button className="story-nav story-nav-next" aria-label="Next story" onClick={() => storyIndex + 1 < storyViewer.length ? setStoryIndex(storyIndex + 1) : setStoryViewer([])}>›</button>
          </section>
        </div>
      )}

      {community.commentPostId !== null && (
        <div className="modal-backdrop" onClick={() => community.setCommentPostId(null)}>
          <section className="comments-modal" role="dialog" aria-modal="true" aria-label="Post comments" onClick={(event) => event.stopPropagation()}>
            <div className="notifications-heading"><strong>Comments</strong><button className="text-button" onClick={() => community.setCommentPostId(null)}>Close</button></div>
            <div className="comment-list">{community.comments.map((comment) => <p key={comment.id}><strong>{comment.display_name}</strong> {comment.body}</p>)}</div>
            <form className="comment-form" onSubmit={community.submitComment}><input value={community.commentText} onChange={(event) => community.setCommentText(event.target.value)} maxLength={1000} placeholder="Write a comment…" required /><button className="primary-button">Send</button></form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
