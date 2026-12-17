import type { ReactNode } from "react";
import type { NotificationItem, User } from "../types";

const navigation = [
  ["feed", "Home"],
  ["explore", "Explore"],
  ["reels", "Reels"],
  ["stories", "Stories"],
  ["messages", "Messages"],
  ["bible", "Bible"],
  ["announcements", "Announcements"],
  ["sermons", "Sermons"],
  ["events", "Events"],
  ["give", "Give"],
  ["praise", "Praise"],
  ["profile", "Profile"],
] as const;

type AppShellProps = {
  user: User;
  active: string;
  title: string;
  theme: "light" | "dark";
  unreadCount: number;
  notificationsOpen: boolean;
  notifications: NotificationItem[];
  error: string;
  notice: string;
  navigate: (path: string, section?: string) => void;
  setTheme: (theme: "light" | "dark") => void;
  loadNotifications: () => void;
  setNotificationsOpen: (open: boolean) => void;
  signOut: () => void;
  children: ReactNode;
};

export function AppShell(props: AppShellProps) {
  const notificationText = (item: NotificationItem) => {
    if (item.type === "like") return "liked a post";
    if (item.type === "comment") return "commented on a post";
    if (item.type === "follow") return "followed you";
    if (item.type === "report") return "reported a post";
    return "sent an update";
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); props.navigate("/", "feed"); }}>
          <img src="/images/cop-agona-logo.jpg" alt="COP Agona Ahanta" />
        </a>
        <p className="church-label">{props.user.church_name}</p>
        <nav aria-label="Main navigation">
          {navigation.map(([key, label]) => (
            <button key={key} className={`nav-link ${props.active === key ? "active" : ""}`} onClick={() => props.navigate(key === "feed" ? "/" : `/${key}`, key)}>
              <span className="nav-indicator" />{label}
            </button>
          ))}
          {["admin", "moderator"].includes(props.user.role) && <button className={`nav-link ${props.active === "admin" ? "active" : ""}`} onClick={() => props.navigate("/admin")}>Administration</button>}
        </nav>
        <div className="account-card">
          <span className="avatar">{props.user.display_name.slice(0, 1).toUpperCase()}</span>
          <div><strong>{props.user.display_name}</strong><small>@{props.user.username}</small></div>
          <button aria-label="Sign out" className="signout-button" onClick={props.signOut}>↗</button>
        </div>
      </aside>
      <main className="content">
        <header className="content-header">
          <div><p className="eyebrow">{props.user.church_name}</p><h1>{props.title}</h1></div>
          <div className="header-actions">
            <button className="notification-button" aria-label={props.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} title={props.theme === "dark" ? "Light theme" : "Dark theme"} onClick={() => props.setTheme(props.theme === "dark" ? "light" : "dark")}>{props.theme === "dark" ? "☀" : "☾"}</button>
            <button className="notification-button" aria-label="Notifications" onClick={props.loadNotifications}>♧{props.unreadCount > 0 && <span className="notification-count">{props.unreadCount > 99 ? "99+" : props.unreadCount}</span>}</button>
            <button className="avatar avatar-small" title={props.user.display_name}>{props.user.display_name.slice(0, 1).toUpperCase()}</button>
          </div>
        </header>
        {props.notificationsOpen && <section className="notifications-panel"><div className="notifications-heading"><strong>Notifications</strong><button className="text-button" onClick={() => props.setNotificationsOpen(false)}>Close</button></div>{props.notifications.length ? props.notifications.map((item) => <p key={item.id}>{item.actor_name || "Your community"} {notificationText(item)}</p>) : <p>No notifications yet.</p>}</section>}
        {props.error && <p className="error" role="alert">{props.error}</p>}
        {props.notice && <p className="success" role="status">{props.notice}</p>}
        {props.children}
      </main>
    </div>
  );
}
