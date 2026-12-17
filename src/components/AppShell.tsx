import { useState, type ReactNode } from "react";
import type { NotificationItem, User } from "../types";

const navigation = [
  ["feed", "Home"],
  ["bible", "Bible"],
  ["reels", "Reels"],
  ["messages", "Messages"],
  ["sermons", "Sermons"],
] as const;

type AppShellProps = {
  user: User;
  active: string;
  title: string;
  theme: "light" | "dark";
  unreadCount: number;
  notificationsOpen: boolean;
  notifications: NotificationItem[];
  announcementsContent: ReactNode;
  error: string;
  notice: string;
  navigate: (path: string, section?: string) => void;
  setTheme: (theme: "light" | "dark") => void;
  loadNotifications: () => void;
  setNotificationsOpen: (open: boolean) => void;
  compose: () => void;
  signOut: () => void;
  children: ReactNode;
};

function NavigationIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    feed: <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9M9 21v-7h6v7" /></>,
    bible: <><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M12 5v7m-3.5-3.5h7" /></>,
    reels: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m10 8 6 4-6 4zM3 9h18M8 4l3 5m3-5 3 5" /></>,
    messages: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></>,
    sermons: <><path d="M3 9v6h4l5 4V5L7 9z" /><path d="M16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

export function AppShell(props: AppShellProps) {
  const [notificationTab, setNotificationTab] = useState<"activity" | "announcements">("activity");
  const notificationText = (item: NotificationItem) => {
    if (item.type === "like") return "liked a post";
    if (item.type === "comment") return "commented on a post";
    if (item.type === "follow") return "followed you";
    if (item.type === "report") return "reported a post";
    return "sent an update";
  };

  const openProfile = () => props.navigate("/profile", "profile");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); props.navigate("/", "feed"); }}>
          <img src="/images/cop-agona-logo.jpg" alt="" />
        </a>
        <p className="church-label">{props.user.church_name}</p>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(([key, label]) => (
            <button key={key} className={`nav-link ${props.active === key ? "active" : ""}`} aria-current={props.active === key ? "page" : undefined} onClick={() => props.navigate(key === "feed" ? "/" : `/${key}`, key)}>
              <NavigationIcon name={key} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="account-card">
          <button type="button" className="account-profile" onClick={openProfile} aria-label="Open profile and more options">
            <span className="avatar">{props.user.display_name.slice(0, 1).toUpperCase()}</span>
            <span className="account-copy"><strong>{props.user.display_name}</strong><small>@{props.user.username}</small></span>
          </button>
          <button aria-label="Sign out" className="signout-button" onClick={props.signOut}>↗</button>
        </div>
      </aside>
      <main className="content">
        <header className="content-header">
          <div><p className="eyebrow">{props.user.church_name}</p><h1>{props.title}</h1></div>
          <div className="header-actions">
            <button className="notification-button" aria-label={props.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} title={props.theme === "dark" ? "Light theme" : "Dark theme"} onClick={() => props.setTheme(props.theme === "dark" ? "light" : "dark")}>{props.theme === "dark" ? "☀" : "☾"}</button>
            <button className="notification-button" aria-label="Notifications" aria-expanded={props.notificationsOpen} onClick={() => { setNotificationTab("activity"); props.loadNotifications(); }}>♧{props.unreadCount > 0 && <span className="notification-count">{props.unreadCount > 99 ? "99+" : props.unreadCount}</span>}</button>
            <button type="button" className="avatar avatar-small profile-action" title="Profile and more" aria-label="Profile and more" onClick={openProfile}>{props.user.display_name.slice(0, 1).toUpperCase()}</button>
          </div>
        </header>
        {props.notificationsOpen && (
          <section className="notifications-panel" aria-label="Notifications">
            <div className="notifications-heading"><strong>Notifications</strong><button className="text-button" onClick={() => props.setNotificationsOpen(false)}>Close</button></div>
            <div className="notification-tabs" role="tablist" aria-label="Notification type">
              <button type="button" role="tab" aria-selected={notificationTab === "activity"} className={notificationTab === "activity" ? "selected" : ""} onClick={() => setNotificationTab("activity")}>Activity</button>
              <button type="button" role="tab" aria-selected={notificationTab === "announcements"} className={notificationTab === "announcements" ? "selected" : ""} onClick={() => setNotificationTab("announcements")}>Announcements</button>
            </div>
            {notificationTab === "activity"
              ? props.notifications.length
                ? props.notifications.map((item) => <p key={item.id}>{item.actor_name || "Your community"} {notificationText(item)}</p>)
                : <p className="notification-empty">You’re all caught up.</p>
              : props.announcementsContent}
          </section>
        )}
        {props.error && <p className="error" role="alert">{props.error}</p>}
        {props.notice && <p className="success" role="status">{props.notice}</p>}
        {props.children}
      </main>
      {props.active !== "create" && <button type="button" className="compose-fab" aria-label="Create a post" title="Create a post" onClick={props.compose}><span aria-hidden="true">＋</span></button>}
      <nav className="mobile-nav" aria-label="Main navigation">
        {navigation.map(([key, label]) => (
          <button key={key} className={`mobile-nav-link ${props.active === key ? "active" : ""}`} aria-current={props.active === key ? "page" : undefined} onClick={() => props.navigate(key === "feed" ? "/" : `/${key}`, key)}>
            <NavigationIcon name={key} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
