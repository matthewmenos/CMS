import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import type { CommunityGroup, Conversation, DirectMessage, GroupMessage, User } from "../types";

export function useMessages(user: User | null, active: string) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [threadMessages, setThreadMessages] = useState<DirectMessage[]>([]);
  const [messageRecipient, setMessageRecipient] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [messageMedia, setMessageMedia] = useState<File | null>(null);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<CommunityGroup | null>(null);
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [mode, setMode] = useState<"direct" | "groups">("direct");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || active !== "messages") return;
    request<CommunityGroup[]>("/api/groups").then((result) => setGroups(result.data ?? [])).catch((cause: Error) => setError(cause.message));
    request<Conversation[]>("/api/messages").then((result) => setConversations(result.data ?? [])).catch((cause: Error) => setError(cause.message));
  }, [active, user]);

  async function openConversation(conversation: Conversation) {
    try {
      const result = await request<{ contact: Conversation; messages: DirectMessage[] }>(`/api/messages?with=${encodeURIComponent(conversation.username)}`);
      if (!result.data) return;
      setSelectedConversation(result.data.contact);
      setThreadMessages(result.data.messages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open conversation.");
    }
  }

  async function startConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = messageRecipient.trim();
    if (username) await openConversation({ member_id: 0, username, display_name: username, avatar_url: "" });
  }

  async function uploadMessageMedia(file: File): Promise<{ key: string; type: string }> {
    const signed = await request<{ upload_url: string; object_key: string }>("/api/upload/presign", {
      method: "POST",
      body: JSON.stringify({ content_type: file.type, filename: file.name, file_size: file.size }),
    });
    if (!signed.data) throw new Error("The attachment could not be prepared.");
    await new Promise<void>((resolve, reject) => {
      const upload = new XMLHttpRequest();
      upload.open("PUT", signed.data!.upload_url);
      upload.setRequestHeader("Content-Type", file.type);
      upload.onload = () => upload.status >= 200 && upload.status < 300 ? resolve() : reject(new Error("Attachment upload failed."));
      upload.onerror = () => reject(new Error("Attachment upload failed."));
      upload.send(file);
    });
    return { key: signed.data.object_key, type: file.type.startsWith("video/") ? "video" : "image" };
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = selectedConversation?.username || messageRecipient.trim();
    if (!recipient || (!messageBody.trim() && !messageMedia)) return;
    try {
      let mediaKey = "";
      let mediaType = "";
      if (messageMedia) {
        const media = await uploadMessageMedia(messageMedia);
        mediaKey = media.key;
        mediaType = media.type;
      }
      const result = await request<{ contact: Conversation; message: DirectMessage }>("/api/messages", {
        method: "POST",
        body: JSON.stringify({ recipient, body: messageBody, media_key: mediaKey, media_type: mediaType }),
      });
      if (!result.data) return;
      setSelectedConversation(result.data.contact);
      setThreadMessages((previous) => [...previous, result.data!.message]);
      setConversations((previous) => [{ ...result.data!.contact, last_message: result.data!.message.body || "Sent an attachment", unread_count: 0 }, ...previous.filter((item) => item.username !== recipient)]);
      setMessageBody("");
      setMessageMedia(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send message.");
    }
  }

  async function openGroup(group: CommunityGroup) {
    try {
      if (!group.is_member) await request(`/api/groups/${group.id}/join`, { method: "POST" });
      const [detail, messages] = await Promise.all([
        request<CommunityGroup>(`/api/groups/${group.id}`),
        request<GroupMessage[]>(`/api/groups/${group.id}/messages`),
      ]);
      setSelectedGroup(detail.data ?? group);
      setGroupMessages(messages.data ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open group.");
    }
  }

  async function sendGroupMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroup || (!messageBody.trim() && !messageMedia)) return;
    try {
      let mediaKey = "";
      let mediaType = "";
      if (messageMedia) {
        const media = await uploadMessageMedia(messageMedia);
        mediaKey = media.key;
        mediaType = media.type;
      }
      const result = await request<GroupMessage>(`/api/groups/${selectedGroup.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: messageBody, media_key: mediaKey, media_type: mediaType }),
      });
      if (result.data) setGroupMessages((previous) => [...previous, result.data!]);
      setMessageBody("");
      setMessageMedia(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send group message.");
    }
  }

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<CommunityGroup>("/api/groups", { method: "POST", body: JSON.stringify({ name: form.get("name"), description: form.get("description") }) });
      if (result.data) setGroups((previous) => [result.data!, ...previous]);
      event.currentTarget.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create group.");
    }
  }

  return {
    conversations, selectedConversation, threadMessages, messageRecipient, setMessageRecipient,
    messageBody, setMessageBody, messageMedia, setMessageMedia, groups, selectedGroup,
    groupMessages, mode, setMode, error, setError, openConversation, startConversation,
    sendMessage, openGroup, sendGroupMessage, createGroup,
  };
}
