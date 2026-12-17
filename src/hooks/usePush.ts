import { useEffect } from "react";
import { request } from "../api";
import type { NativePushPlugin, NotificationItem, User } from "../types";

export function usePush(user: User | null, setNotice: (notice: string) => void, setUnreadCount: (count: number) => void) {
  useEffect(() => {
    if (!user) return;
    const bridge = (window as Window & { Capacitor?: { Plugins?: { PushNotifications?: NativePushPlugin }; getPlatform?: () => string } }).Capacitor;
    const push = bridge?.Plugins?.PushNotifications;
    if (!push) return;
    let disposed = false;
    const listeners: Array<{ remove(): Promise<void> }> = [];

    void (async () => {
      const permission = await push.requestPermissions();
      if (permission.receive !== "granted") return;
      const received = await push.addListener("pushNotificationReceived", (event) => {
        const title = event.data?.title ?? event.title ?? "New notification";
        const body = event.data?.body ?? event.body ?? "";
        setNotice(body ? `${title}: ${body}` : title);
        void request<NotificationItem[]>("/api/notifications").then((result) => setUnreadCount(result.unread_count ?? 0)).catch(() => undefined);
      });
      listeners.push(received);
      const registered = await push.addListener("registration", (event) => {
        if (!event.value) return;
        void request("/api/save-fcm-token", { method: "POST", body: JSON.stringify({ token: event.value, platform: bridge.getPlatform?.() === "ios" ? "ios" : "android" }) }).catch(() => undefined);
      });
      listeners.push(registered);
      if (!disposed) await push.register();
    })().catch(() => undefined);

    return () => {
      disposed = true;
      void Promise.all(listeners.map((listener) => listener.remove()));
    };
  }, [user, setNotice, setUnreadCount]);
}
