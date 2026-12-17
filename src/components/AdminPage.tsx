import type { FormEvent } from "react";
import type { AdminMember, AdminSummary, CheckinRecord, CommunityEvent, GivingRecord, LedgerData, Post } from "../types";

type AdminPageProps = {
  summary: AdminSummary | null;
  tab: "members" | "posts" | "giving" | "events" | "checkin" | "ledger";
  setTab: (tab: "members" | "posts" | "giving" | "events" | "checkin" | "ledger") => void;
  members: AdminMember[];
  posts: Post[];
  giving: GivingRecord[];
  events: CommunityEvent[];
  checkins: CheckinRecord[];
  ledger: LedgerData | null;
  toggleMember: (member: AdminMember) => void;
  changeMemberRole: (memberId: number, role: string) => void;
  removePost: (postId: number) => void;
  confirmGiving: (recordId: number) => void;
  createEvent: (event: FormEvent<HTMLFormElement>) => void;
  checkInChild: (event: FormEvent<HTMLFormElement>) => void;
  checkOutChild: (checkinId: number) => void;
};

export function AdminPage(props: AdminPageProps) {
  return (
    <section className="admin-content">
      <div className="admin-stats">
        {[
          ["Members", props.summary?.global_users ?? "—"],
          ["Posts", props.summary?.posts ?? "—"],
          ["Stories", props.summary?.stories ?? "—"],
          ["Confirmed giving", props.summary ? `GHS ${Number(props.summary.giving_total).toFixed(2)}` : "—"],
        ].map(([label, value]) => <article className="admin-stat" key={label}><small>{label}</small><strong>{value}</strong></article>)}
      </div>
      <div className="admin-tabs">
        {(["members", "posts", "giving", "events", "checkin", "ledger"] as const).map((tab) => <button key={tab} className={props.tab === tab ? "selected" : ""} onClick={() => props.setTab(tab)}>{tab === "checkin" ? "Check-in" : tab[0].toUpperCase() + tab.slice(1)}</button>)}
      </div>
      {props.tab === "members" ? (
        <div className="admin-list">
          {props.members.map((member) => (
            <article className="admin-row" key={member.id}>
              <div><strong>{member.username}</strong><small>{member.email} · {member.is_active ? "Active" : "Suspended"}</small></div>
              <select aria-label={`Role for ${member.username}`} value={member.role} onChange={(event) => props.changeMemberRole(member.id, event.target.value)}>
                <option value="member">Member</option><option value="moderator">Moderator</option><option value="admin">Admin</option>
              </select>
              <button className="secondary-button" disabled={member.role === "admin"} onClick={() => props.toggleMember(member)}>{member.is_active ? "Suspend" : "Activate"}</button>
            </article>
          ))}
          {props.members.length === 0 && <p className="empty-note">No members found.</p>}
        </div>
      ) : props.tab === "posts" ? (
        <div className="admin-list">
          {props.posts.map((post) => (
            <article className="admin-row" key={post.id}>
              <div><strong>{post.display_name}</strong><small>{post.caption || "Media post"}</small></div>
              <button className="secondary-button" onClick={() => props.removePost(post.id)}>Remove post</button>
            </article>
          ))}
          {props.posts.length === 0 && <p className="empty-note">No posts found.</p>}
        </div>
      ) : props.tab === "giving" ? (
        <div className="admin-list">
          {props.giving.map((record) => (
            <article className="admin-row" key={record.id}>
              <div><strong>{record.display_name || "Anonymous"} · {record.currency} {Number(record.amount).toFixed(2)}</strong><small>{record.category} · {record.status}</small></div>
              {record.status !== "confirmed" && <button className="secondary-button" onClick={() => props.confirmGiving(record.id)}>Confirm</button>}
            </article>
          ))}
          {props.giving.length === 0 && <p className="empty-note">No giving records found.</p>}
        </div>
      ) : props.tab === "events" ? (
        <div className="feed-column">
          <form className="auth-card" onSubmit={props.createEvent}>
            <p className="eyebrow">CHURCH CALENDAR</p>
            <label>Event title<input name="title" required maxLength={160} /></label>
            <label>Description<textarea name="description" rows={3} /></label>
            <label>Location<input name="location" /></label>
            <label>Starts<input name="starts_at" type="datetime-local" required /></label>
            <label>Ends<input name="ends_at" type="datetime-local" /></label>
            <button className="primary-button">Create event</button>
          </form>
          {props.events.map((event) => <article className="admin-row" key={event.id}><div><strong>{event.title}</strong><small>{new Date(event.starts_at).toLocaleString()} · {event.location}</small></div></article>)}
        </div>
      ) : props.tab === "checkin" ? (
        <div className="feed-column">
          <form className="auth-card" onSubmit={props.checkInChild}>
            <p className="eyebrow">CHILD CHECK-IN</p>
            <label>Parent<select name="parent_id" required defaultValue=""><option value="" disabled>Select a parent</option>{props.members.map((member) => <option key={member.id} value={member.id}>{member.username}</option>)}</select></label>
            <label>Child first name<input name="first_name" required /></label>
            <label>Child last name<input name="last_name" required /></label>
            <label>Date of birth<input name="date_of_birth" type="date" /></label>
            <button className="primary-button">Check in child</button>
          </form>
          <div className="admin-list">
            {props.checkins.map((checkin) => (
              <article className="admin-row" key={checkin.id}>
                <div><strong>{checkin.child_name} · {checkin.security_key}</strong><small>Parent: {checkin.parent_name} · {checkin.checkout_time ? "Checked out" : "In care"}</small></div>
                {!checkin.checkout_time && <button className="secondary-button" onClick={() => props.checkOutChild(checkin.id)}>Check out</button>}
              </article>
            ))}
          </div>
        </div>
      ) : (
        <section className="ledger-summary">
          <div className="admin-stats">
            <article className="admin-stat"><small>Confirmed total</small><strong>GHS {Number(props.ledger?.total_giving ?? 0).toFixed(2)}</strong></article>
            <article className="admin-stat"><small>This month</small><strong>GHS {Number(props.ledger?.month_giving ?? 0).toFixed(2)}</strong></article>
            <article className="admin-stat"><small>Records</small><strong>{props.ledger?.record_count ?? 0}</strong></article>
          </div>
          {props.ledger?.records.map((record) => <article className="admin-row" key={record.id}><div><strong>{record.display_name || "Anonymous"} · {record.currency} {Number(record.amount).toFixed(2)}</strong><small>{record.category} · {record.status}</small></div></article>)}
        </section>
      )}
    </section>
  );
}
