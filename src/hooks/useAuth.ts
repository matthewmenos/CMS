import { useEffect, useState, type FormEvent } from "react";
import { clearCsrfToken, request } from "../api";
import type { User } from "../types";

export function useAuth(navigate: (path: string, section?: string) => void) {
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    request<{ user: User }>("/api/auth/me")
      .then((result) => setUser(result.data?.user ?? null))
      .catch(() => setUser(null));
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>, page: string) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const isSignup = page === "/auth/signup";
    const isResetRequest = page === "/auth/reset-request";
    const isResetConfirm = page.startsWith("/auth/reset-password/");

    try {
      if (isResetRequest) {
        await request("/api/auth/password-reset/request", { method: "POST", body: JSON.stringify(Object.fromEntries(form.entries())) });
        setNotice("If the email exists, a reset link has been sent.");
        return;
      }
      if (isResetConfirm) {
        const token = decodeURIComponent(page.slice("/auth/reset-password/".length));
        await request("/api/auth/password-reset/confirm", {
          method: "POST",
          body: JSON.stringify({ token, password: form.get("password"), confirm: form.get("confirm") }),
        });
        setNotice("Password updated. You can now sign in.");
        navigate("/auth/login", "feed");
        return;
      }

      await request(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const current = await request<{ user: User }>("/api/auth/me");
      setUser(current.data?.user ?? null);
      navigate("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut(navigate: (path: string, section?: string) => void) {
    try {
      await request("/api/auth/logout", { method: "POST" });
      clearCsrfToken();
      setUser(null);
      navigate("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  return { user, setUser, busy, error, setError, notice, setNotice, submitAuth, signOut };
}
