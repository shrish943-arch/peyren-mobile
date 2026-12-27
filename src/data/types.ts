/**
 * Domain + Database types aligned with the Peyren web app
 * (`peyren-web-src/src/lib/types.ts`) and production Supabase tables.
 * Cross-checked against web `.from('...')` usage. No DB migrations from mobile.
 */

export type UserRole = "owner" | "tenant";
export type FlatStatus = "vacant" | "occupied";
export type JoinRequestStatus = "pending" | "approved" | "rejected";
export type BillStatus = "pending" | "paid";
export type PaymentMethod = "manual" | "razorpay";
export type OldDueStatus = "proposed" | "accepted" | "rejected" | "cancelled";
export type ReadingType = "initial" | "monthly";
export type ReadingStatus = "submitted" | "missed" | "corrected";
export type CorrectionStatus = "pending" | "submitted" | "approved" | "rejected";
export interface ReadingWindowStatus {
  status: "before_window" | "window_open" | "grace_period" | "closed" | "submitted" | "missed";
  window_start: string;
  window_end: string;
  grace_end: string;
  message: string;
}
export type BillingInterval = "monthly" | "yearly";

export const MOVE_OUT_REQUEST_PREFIX = "move-out:";

export function isMoveOutRequest(request: Pick<JoinRequest, "govt_id_url">) {
  return request.govt_id_url.startsWith(MOVE_OUT_REQUEST_PREFIX);
}

export interface UserProfile {
  id: string;
  role: UserRole;
  full_name: string;
  email: string | null;
  phone: string | null;
  avatar_url?: string | null;
  /** Set server-side after MSG91 OTP (web). Mobile does not write this in Phase 1. */
  phone_verified?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Building {
  id: string;
  owner_id: string;
  name: string;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  address?: string | null;
  rate_per_unit: number;
  building_code: string;
  reading_deadline_day: number;
  created_at: string;
}

/** Limited fields returned by the secure search_building_by_code RPC. */
export interface BuildingSearchResult {
  id: string;
  name: string;
  building_code: string;
  city: string;
}

export interface Floor {
  id: string;
  building_id: string;
  floor_number: number;
  created_at: string;
}

export interface Flat {
  id: string;
  floor_id: string;
  flat_number: string;
  rent_amount: number;
  status: FlatStatus;
  created_at: string;
}

export interface Tenant {
  id: string;
  auth_user_id: string;
  flat_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  status: string;
  created_at: string;
}

export interface Tenancy {
  id: string;
  tenant_id: string;
  flat_id: string;
  building_id: string;
  move_in_date: string | null;
  move_out_date: string | null;
  status: string;
  created_at: string;
}

export interface OwnerApproveJoinRequestResult {
  tenant_id: string;
  tenancy_id: string;
  success?: boolean;
  error?: string;
}

export interface OwnerMoveOutTenancyResult {
  tenancy_id: string;
}

export interface SubmitInitialReadingResult {
  reading_id: string;
  tenancy_id: string;
}

export interface SubmitMonthlyReadingResult {
  reading_id: string;
  tenancy_id: string;
  month: string;
}

export interface JoinRequest {
  id: string;
  tenant_auth_id: string;
  building_id: string;
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  govt_id_url: string;
  status: JoinRequestStatus;
  created_at: string;
}

export interface ReadingCorrection {
  id: string;
  bill_id: string;
  original_reading_id: string;
  corrected_reading_id: string | null;
  requested_by: string;
  reason: string;
  status: CorrectionStatus;
  requested_at: string;
  submitted_at: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface ElectricityMeter {
  id: string;
  flat_id: string;
  reading_value: number;
  reading_photo_url: string | null;
  submitted_by: string;
  submitted_at: string;
  reading_type: ReadingType;
  reading_month: string | null;
  reading_status: ReadingStatus;
}

export interface Bill {
  id: string;
  flat_id: string;
  tenant_id: string;
  month: string;
  rent_amount: number;
  electricity_charge: number;
  units?: number;
  total_amount: number;
  status: BillStatus;
  payment_method: PaymentMethod;
  razorpay_payment_id: string | null;
  paid_at: string | null;
  is_locked: boolean;
  is_immutable: boolean;
  billing_months_covered: string[];
  last_billed_reading_id: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  sender_id: string;
  sender_name: string;
  recipient_id: string | null;
  building_id: string;
  content: string;
  is_broadcast: boolean;
  is_read: boolean;
  created_at: string;
}

/** Old dues: money owed from before the tenant joined Peyren. */
export interface OldDue {
  id: string;
  tenancy_id: string;
  amount: number;
  description: string;
  status: OldDueStatus;
  reject_reason: string | null;
  amount_paid: number;
  created_at: string;
  responded_at: string | null;
  cancelled_at: string | null;
}

export interface OldDuePayment {
  id: string;
  due_id: string;
  amount: number;
  paid_on: string | null;
  balance_after: number | null;
  receipt_no: string | null;
  created_at: string;
}

export interface OldDueWithPayments extends OldDue {
  payments: OldDuePayment[];
}

/** Announcement (building-specific, one-way broadcast from owner to tenants). */
export interface Announcement {
  id: string;
  building_id: string;
  owner_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

/** Dispute conversation between owner and tenant. */
export interface Dispute {
  id: string;
  tenancy_id: string;
  building_id: string;
  owner_id: string;
  tenant_id: string;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
}

/** Dispute message. */
export interface DisputeMessage {
  id: string;
  dispute_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
}

/** UI dispute message with client-computed sender_name and is_read. */
export interface DisputeMessageUI extends DisputeMessage {
  sender_name: string;
  is_read: boolean;
}

/** Help session (temporary support session between a user and Peyren Support). */
export interface HelpSession {
  id: string;
  building_id: string;
  user_id: string;
  support_user_id: string;
  status: string;
  ended_at: string | null;
  ended_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Help message (temporary, deleted when session ends). */
export interface HelpMessage {
  id: string;
  session_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
}

/** UI help message with client-computed sender_name and is_read. */
export interface HelpMessageUI extends HelpMessage {
  sender_name: string;
  is_read: boolean;
}

/** Dispute with last message and unread count for list display. */
export interface DisputeWithLastMessage extends Dispute {
  other_participant_name: string;
  building_name: string;
  flat_number: string | null;
  last_message: DisputeMessageUI | null;
  last_message_at: string | null;
  unread_count: number;
}

/** Help session with last message for list display. */
export interface HelpSessionWithLastMessage extends HelpSession {
  other_participant_name: string;
  building_name: string;
  flat_number: string | null;
  last_message: HelpMessageUI | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface Conversation {
  id: string;
  tenancy_id: string;
  building_id: string;
  owner_id: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

/** Database row shape for the messages table (no UI-only fields). */
export interface DbMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_at: string | null;
}

/** UI message shape: DB fields plus client-computed sender_name and is_read. */
export interface ConversationMessage extends DbMessage {
  sender_name: string;
  is_read: boolean;
}

export interface ConversationWithLastMessage extends Conversation {
  other_participant_name: string;
  building_name: string;
  flat_number: string | null;
  last_message: ConversationMessage | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface PlanLimits {
  buildings: number;
  flats: number;
  tenants: number;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  currency: string;
  billing_interval: BillingInterval | string;
  razorpay_plan_id?: string | null;
  features: unknown;
  limits: PlanLimits | Record<string, number> | null;
  is_active: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface Subscription {
  id: string;
  owner_id: string;
  plan_id: string;
  razorpay_subscription_id?: string | null;
  razorpay_customer_id?: string | null;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_start?: string | null;
  trial_end?: string | null;
  cancelled_at?: string | null;
  ended_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SubscriptionPayment {
  id: string;
  owner_id: string;
  subscription_id: string | null;
  plan_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_order_id?: string | null;
  amount: number;
  currency: string;
  status: string;
  payment_method: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at?: string;
}

export type SubscriptionWithPlan = Subscription & { plan: Plan | null };

export interface UserPreferences {
  user_id: string;
  theme?: string;
  language: string;
  date_format: string;
  time_format: string;
  currency: string;
  time_zone: string;
}

export interface NotificationPreferences {
  user_id: string;
  email_notifications: boolean;
  push_notifications: boolean;
  whatsapp_notifications: boolean;
  rent_due_reminders: boolean;
  payment_confirmations: boolean;
  maintenance_updates: boolean;
  tenant_joined: boolean;
  app_updates: boolean;
}

type Rel = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne?: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

/** Domain shape of public tables (documentation / future codegen). Not wired to createClient yet. */
export type Database = {
  public: {
    Tables: {
      user_profiles: {
        Row: UserProfile;
        Insert: Omit<UserProfile, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<UserProfile, "id" | "created_at">>;
        Relationships: Rel[];
      };
      buildings: {
        Row: Building;
        Insert: Omit<Building, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Building, "id" | "created_at">>;
        Relationships: Rel[];
      };
      floors: {
        Row: Floor;
        Insert: Omit<Floor, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Floor, "id" | "created_at">>;
        Relationships: Rel[];
      };
      flats: {
        Row: Flat;
        Insert: Omit<Flat, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Flat, "id" | "created_at">>;
        Relationships: Rel[];
      };
      tenants: {
        Row: Tenant;
        Insert: Omit<Tenant, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Tenant, "id" | "created_at">>;
        Relationships: Rel[];
      };
      tenancies: {
        Row: Tenancy;
        Insert: Omit<Tenancy, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Tenancy, "id" | "created_at">>;
        Relationships: Rel[];
      };
      join_requests: {
        Row: JoinRequest;
        Insert: Omit<JoinRequest, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<JoinRequest, "id" | "created_at">>;
        Relationships: Rel[];
      };
      electricity_meters: {
        Row: ElectricityMeter;
        Insert: Omit<ElectricityMeter, "id"> & { id?: string };
        Update: Partial<Omit<ElectricityMeter, "id">>;
        Relationships: Rel[];
      };
      bills: {
        Row: Bill;
        Insert: Omit<Bill, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<Bill, "id" | "created_at">>;
        Relationships: Rel[];
      };
      messages: {
        Row: DbMessage;
        Insert: Omit<DbMessage, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<DbMessage, "id" | "created_at">>;
        Relationships: Rel[];
      };
      conversations: {
        Row: Conversation;
        Insert: Omit<Conversation, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<Conversation, "id" | "created_at">>;
        Relationships: Rel[];
      };
      subscriptions: {
        Row: Subscription;
        Insert: Omit<Subscription, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<Subscription, "id" | "created_at">>;
        Relationships: Rel[];
      };
      payments: {
        Row: SubscriptionPayment;
        Insert: Omit<SubscriptionPayment, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<SubscriptionPayment, "id" | "created_at">>;
        Relationships: Rel[];
      };
      reading_corrections: {
        Row: ReadingCorrection;
        Insert: Omit<ReadingCorrection, "id" | "requested_at"> & { id?: string; requested_at?: string };
        Update: Partial<Omit<ReadingCorrection, "id" | "requested_at">>;
        Relationships: Rel[];
      };
      announcements: {
        Row: Announcement;
        Insert: Omit<Announcement, "id" | "created_at" | "updated_at"> & { id?: string; created_at?: string; updated_at?: string };
        Update: Partial<Omit<Announcement, "id" | "created_at">>;
        Relationships: Rel[];
      };
      disputes: {
        Row: Dispute;
        Insert: Omit<Dispute, "id" | "created_at" | "updated_at"> & { id?: string; created_at?: string; updated_at?: string };
        Update: Partial<Omit<Dispute, "id" | "created_at">>;
        Relationships: Rel[];
      };
      dispute_messages: {
        Row: DisputeMessage;
        Insert: Omit<DisputeMessage, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<DisputeMessage, "id" | "created_at">>;
        Relationships: Rel[];
      };
      help_sessions: {
        Row: HelpSession;
        Insert: Omit<HelpSession, "id" | "created_at" | "updated_at"> & { id?: string; created_at?: string; updated_at?: string };
        Update: Partial<Omit<HelpSession, "id" | "created_at">>;
        Relationships: Rel[];
      };
      help_messages: {
        Row: HelpMessage;
        Insert: Omit<HelpMessage, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<HelpMessage, "id" | "created_at">>;
        Relationships: Rel[];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
