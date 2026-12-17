export type User = {
  id: number;
  username: string;
  display_name: string;
  role: string;
  church_name: string;
};

export type NativePushEvent = {
  value?: string;
  title?: string;
  body?: string;
  data?: Record<string, string>;
  notification?: {
    title?: string;
    body?: string;
    data?: Record<string, string>;
  };
};

export type NativePushPlugin = {
  requestPermissions(): Promise<{ receive: string }>;
  register(): Promise<void>;
  addListener(
    eventName: "registration" | "pushNotificationReceived" | "pushNotificationActionPerformed",
    listener: (event: NativePushEvent) => void,
  ): Promise<{ remove(): Promise<void> }>;
};

export type ApiResult<T> = {
  ok: boolean;
  data?: T;
  user?: User;
  error?: string;
  next_cursor?: number | null;
  unread_count?: number;
};

export type Post = {
  id: number;
  caption: string;
  media_type: string;
  media_url: string;
  display_name: string;
  created_at: string;
  like_count: number;
  liked: boolean;
};

export type Story = {
  id: number;
  member_id: number;
  display_name: string;
  media_type: string;
  media_url: string;
  caption: string;
  created_at: string;
  avatar_url: string;
};

export type Conversation = {
  member_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  last_message?: string;
  last_message_at?: string;
  unread_count?: number;
};

export type DirectMessage = {
  id: number;
  sender_id: number;
  recipient_id: number;
  body: string;
  media_key?: string;
  media_type?: string;
  media_url?: string;
  created_at: string;
};

export type CommunityGroup = {
  id: number;
  name: string;
  description: string;
  avatar_url: string;
  is_member: boolean;
};

export type GroupMessage = DirectMessage & {
  display_name?: string;
  avatar_url?: string;
};

export type Profile = {
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string;
  avatar_key?: string;
  follower_count: number;
  following_count: number;
  post_count: number;
  is_following: boolean;
  is_own: boolean;
  posts: Post[];
};

export type CommunityEvent = {
  id: number;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  banner_url: string;
};

export type PrayerRequest = {
  id: number;
  title: string;
  body: string;
  display_name: string;
  avatar_url: string;
};

export type Comment = {
  id: number;
  display_name: string;
  body: string;
};

export type SearchResult = {
  type: "member" | "post" | "event";
  id?: number;
  username?: string;
  display_name?: string;
  caption?: string;
  title?: string;
};

export type NotificationItem = {
  id: number;
  type: string;
  actor_name?: string;
  is_read: number;
  created_at: string;
};

export type AdminSummary = {
  members: number;
  posts: number;
  stories: number;
  comments: number;
  giving_total: number | string;
  global_users: number;
};

export type AdminMember = {
  id: number;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
};

export type GivingRecord = {
  id: number;
  amount: number;
  currency: string;
  category: string;
  status: string;
  display_name?: string;
};

export type CheckinRecord = {
  id: number;
  child_name: string;
  parent_name: string;
  security_key: string;
  checkout_time: string | null;
};

export type LedgerData = {
  records: GivingRecord[];
  total_giving: number;
  month_giving: number;
  record_count: number;
};
