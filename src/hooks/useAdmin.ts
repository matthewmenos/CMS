import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import type { AdminMember, AdminSummary, CheckinRecord, CommunityEvent, GivingRecord, LedgerData, Post, User } from "../types";

export function useAdmin(user: User | null, active: string) {
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [giving, setGiving] = useState<GivingRecord[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [checkins, setCheckins] = useState<CheckinRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [tab, setTab] = useState<"members" | "posts" | "giving" | "events" | "checkin" | "ledger">("members");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!user || active !== "admin") return;
    Promise.all([request<AdminSummary>("/api/admin/"), request<AdminMember[]>("/api/admin/members")])
      .then(([summaryResult, membersResult]) => {
        setSummary(summaryResult.data ?? null);
        setMembers(membersResult.data ?? []);
      })
      .catch((cause: Error) => setError(cause.message));
  }, [active, user]);

  useEffect(() => {
    if (!user || active !== "admin") return;
    if (tab === "posts") request<Post[]>("/api/admin/posts").then((result) => setPosts(result.data ?? [])).catch((cause: Error) => setError(cause.message));
    if (tab === "giving") request<GivingRecord[]>("/api/admin/giving").then((result) => setGiving(result.data ?? [])).catch((cause: Error) => setError(cause.message));
    if (tab === "events") request<CommunityEvent[]>("/api/admin/events").then((result) => setEvents(result.data ?? [])).catch((cause: Error) => setError(cause.message));
    if (tab === "checkin") request<CheckinRecord[]>("/api/admin/checkin").then((result) => setCheckins(result.data ?? [])).catch((cause: Error) => setError(cause.message));
    if (tab === "ledger") request<LedgerData>("/api/admin/ledger").then((result) => setLedger(result.data ?? null)).catch((cause: Error) => setError(cause.message));
  }, [active, tab, user]);

  async function toggleMember(member: AdminMember) {
    try {
      const result = await request<{ is_active: boolean }>(`/api/admin/members/${member.id}/toggle`, { method: "POST" });
      const activeState = result.data?.is_active;
      if (activeState !== undefined) setMembers((previous) => previous.map((entry) => entry.id === member.id ? { ...entry, is_active: activeState } : entry));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update member.");
    }
  }

  async function changeMemberRole(memberId: number, role: string) {
    try {
      await request(`/api/admin/members/${memberId}/role`, { method: "POST", body: JSON.stringify({ role }) });
      setMembers((previous) => previous.map((entry) => entry.id === memberId ? { ...entry, role } : entry));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update member role.");
    }
  }

  async function removePost(postId: number) {
    try {
      await request(`/api/admin/posts/${postId}/delete`, { method: "POST" });
      setPosts((previous) => previous.filter((post) => post.id !== postId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove post.");
    }
  }

  async function confirmGiving(recordId: number) {
    try {
      await request(`/api/admin/giving/${recordId}/confirm`, { method: "POST" });
      setGiving((previous) => previous.map((record) => record.id === recordId ? { ...record, status: "confirmed" } : record));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm giving record.");
    }
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request("/api/admin/events/create", { method: "POST", body: JSON.stringify(Object.fromEntries(form.entries())) });
      const result = await request<CommunityEvent[]>("/api/admin/events");
      setEvents(result.data ?? []);
      event.currentTarget.reset();
      setNotice("Event created.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create event.");
    }
  }

  async function checkInChild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const result = await request<CheckinRecord>("/api/admin/checkin", { method: "POST", body: JSON.stringify(Object.fromEntries(form.entries())) });
      if (result.data) setNotice(`Child checked in. Security key: ${result.data.security_key}`);
      const latest = await request<CheckinRecord[]>("/api/admin/checkin");
      setCheckins(latest.data ?? []);
      event.currentTarget.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not check in child.");
    }
  }

  async function checkOutChild(checkinId: number) {
    try {
      await request(`/api/admin/checkin/${checkinId}/checkout`, { method: "POST" });
      setCheckins((previous) => previous.map((checkin) => checkin.id === checkinId ? { ...checkin, checkout_time: new Date().toISOString() } : checkin));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not check out child.");
    }
  }

  return { summary, members, posts, giving, events, checkins, ledger, tab, setTab, error, setError, notice, setNotice, toggleMember, changeMemberRole, removePost, confirmGiving, createEvent, checkInChild, checkOutChild };
}
