import type { FormEvent } from "react";
import type { CommunityGroup, Conversation, DirectMessage, GroupMessage, User } from "../types";

type MessagesPageProps = {
  user: User;
  mode: "direct" | "groups";
  setMode: (mode: "direct" | "groups") => void;
  conversations: Conversation[];
  selectedConversation: Conversation | null;
  threadMessages: DirectMessage[];
  messageRecipient: string;
  setMessageRecipient: (value: string) => void;
  messageBody: string;
  setMessageBody: (value: string) => void;
  setMessageMedia: (file: File | null) => void;
  startConversation: (event: FormEvent<HTMLFormElement>) => void;
  openConversation: (conversation: Conversation) => void;
  sendMessage: (event: FormEvent<HTMLFormElement>) => void;
  groups: CommunityGroup[];
  selectedGroup: CommunityGroup | null;
  groupMessages: GroupMessage[];
  openGroup: (group: CommunityGroup) => void;
  sendGroupMessage: (event: FormEvent<HTMLFormElement>) => void;
  createGroup: (event: FormEvent<HTMLFormElement>) => void;
};

export function MessagesPage(props: MessagesPageProps) {
  return (
    <section className="feed-column">
      <div className="message-mode-tabs">
        <button className={props.mode === "direct" ? "selected" : ""} onClick={() => props.setMode("direct")}>Direct</button>
        <button className={props.mode === "groups" ? "selected" : ""} onClick={() => props.setMode("groups")}>Groups</button>
      </div>
      {props.mode === "direct" ? (
        <section className="messages-layout">
          <aside className="conversation-list">
            <form className="conversation-start" onSubmit={props.startConversation}>
              <input aria-label="Member username" placeholder="Start with a username" value={props.messageRecipient} onChange={(event) => props.setMessageRecipient(event.target.value)} />
              <button className="secondary-button">Open</button>
            </form>
            {props.conversations.map((conversation) => (
              <button className={`conversation-row ${props.selectedConversation?.username === conversation.username ? "selected" : ""}`} key={conversation.username} onClick={() => props.openConversation(conversation)}>
                <span className="avatar">{(conversation.display_name || "?").slice(0, 1).toUpperCase()}</span>
                <span className="conversation-copy"><strong>{conversation.display_name}</strong><small>{conversation.last_message || `@${conversation.username}`}</small></span>
                {!!conversation.unread_count && <span className="unread-count">{conversation.unread_count}</span>}
              </button>
            ))}
            {props.conversations.length === 0 && <p className="conversation-empty">No conversations yet.</p>}
          </aside>
          <section className="conversation-thread" aria-label="Conversation">
            {props.selectedConversation ? (
              <>
                <header className="thread-header"><span className="avatar">{(props.selectedConversation.display_name || "?").slice(0, 1).toUpperCase()}</span><strong>{props.selectedConversation.display_name}</strong><small>@{props.selectedConversation.username}</small></header>
                <div className="thread-messages">
                  {props.threadMessages.map((message) => (
                    <p className={`message-bubble ${message.sender_id === props.user.id ? "mine" : "theirs"}`} key={message.id}>
                      {message.media_url && <a href={message.media_url} target="_blank" rel="noreferrer">Attachment</a>}
                      {message.body && <span>{message.body}</span>}
                      <time>{new Date(message.created_at).toLocaleString()}</time>
                    </p>
                  ))}
                </div>
                <form className="thread-compose" onSubmit={props.sendMessage}>
                  <input aria-label="Attachment" type="file" accept="image/*,video/*,application/pdf" onChange={(event) => props.setMessageMedia(event.currentTarget.files?.[0] ?? null)} />
                  <input aria-label="Message" placeholder="Write a message" maxLength={4000} value={props.messageBody} onChange={(event) => props.setMessageBody(event.target.value)} />
                  <button className="primary-button">Send</button>
                </form>
              </>
            ) : <div className="empty-state"><span>✉</span><h2>Your conversations</h2><p>Select a conversation or open a member by username.</p></div>}
          </section>
        </section>
      ) : (
        <section className="messages-layout">
          <aside className="conversation-list">
            <form className="auth-card group-create-form" onSubmit={props.createGroup}>
              <label>Group name<input name="name" required maxLength={120} /></label>
              <label>Description<input name="description" maxLength={1000} /></label>
              <button className="secondary-button">Create</button>
            </form>
            {props.groups.map((group) => (
              <button className={`conversation-row ${props.selectedGroup?.id === group.id ? "selected" : ""}`} key={group.id} onClick={() => props.openGroup(group)}>
                <span className="avatar">{group.name.slice(0, 1).toUpperCase()}</span>
                <span className="conversation-copy"><strong>{group.name}</strong><small>{group.description || (group.is_member ? "Member" : "Public group")}</small></span>
              </button>
            ))}
          </aside>
          <section className="conversation-thread" aria-label="Group conversation">
            {props.selectedGroup ? (
              <>
                <header className="thread-header"><span className="avatar">{props.selectedGroup.name.slice(0, 1).toUpperCase()}</span><strong>{props.selectedGroup.name}</strong></header>
                <div className="thread-messages">
                  {props.groupMessages.map((message) => (
                    <p className={`message-bubble ${message.sender_id === props.user.id ? "mine" : "theirs"}`} key={message.id}>
                      <strong>{message.display_name}</strong>
                      {message.media_url && <a href={message.media_url} target="_blank" rel="noreferrer">Attachment</a>}
                      {message.body && <span>{message.body}</span>}
                      <time>{new Date(message.created_at).toLocaleString()}</time>
                    </p>
                  ))}
                </div>
                <form className="thread-compose" onSubmit={props.sendGroupMessage}>
                  <input aria-label="Attachment" type="file" accept="image/*,video/*,application/pdf" onChange={(event) => props.setMessageMedia(event.currentTarget.files?.[0] ?? null)} />
                  <input aria-label="Group message" placeholder="Write to the group" maxLength={4000} value={props.messageBody} onChange={(event) => props.setMessageBody(event.target.value)} />
                  <button className="primary-button">Send</button>
                </form>
              </>
            ) : <div className="empty-state"><span>✦</span><h2>Community groups</h2><p>Create or open a public group.</p></div>}
          </section>
        </section>
      )}
    </section>
  );
}
