import { useCallback, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { ConversationMessage } from "@/data/types";

type MessageInsertHandler = (message: ConversationMessage) => void;
type MessageUpdateHandler = (message: ConversationMessage) => void;

/** Subscribe to new messages and read-receipt updates for a single conversation. */
export function useConversationRealtime(
  conversationId: string | null,
  onMessageInsert: MessageInsertHandler,
  onMessageUpdate: MessageUpdateHandler,
) {
  const insertRef = useRef(onMessageInsert);
  const updateRef = useRef(onMessageUpdate);
  insertRef.current = onMessageInsert;
  updateRef.current = onMessageUpdate;

  useEffect(() => {
    if (!conversationId) return;

    const channel = supabase
      .channel(`realtime:conversation:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const msg = payload.new as ConversationMessage;
          insertRef.current(msg);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const msg = payload.new as ConversationMessage;
          updateRef.current(msg);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);
}

/** Subscribe to message inserts/updates across all of a user's conversations. */
export function useUserConversationsRealtime(
  userId: string | null,
  role: "owner" | "tenant",
  conversationIds: string[],
  onMessageInsert: MessageInsertHandler,
  onMessageUpdate: MessageUpdateHandler,
) {
  const insertRef = useRef(onMessageInsert);
  const updateRef = useRef(onMessageUpdate);
  insertRef.current = onMessageInsert;
  updateRef.current = onMessageUpdate;

  useEffect(() => {
    if (!userId || conversationIds.length === 0) return;

    const channel = supabase
      .channel(`realtime:user:${userId}:conversations`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const msg = payload.new as ConversationMessage;
          if (conversationIds.includes(msg.conversation_id)) {
            insertRef.current(msg);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const msg = payload.new as ConversationMessage;
          if (conversationIds.includes(msg.conversation_id)) {
            updateRef.current(msg);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, conversationIds]);
}

// ── Announcements Realtime ──────────────────────────────────────

type AnnouncementInsertHandler = (announcement: any) => void;

/** Subscribe to new announcements for a specific building. */
export function useAnnouncementsRealtime(
  buildingId: string | null,
  onAnnouncementInsert: AnnouncementInsertHandler,
) {
  const handlerRef = useRef(onAnnouncementInsert);
  handlerRef.current = onAnnouncementInsert;

  useEffect(() => {
    if (!buildingId) return;

    const channel = supabase
      .channel(`realtime:announcements:building:${buildingId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "announcements",
          filter: `building_id=eq.${buildingId}`,
        },
        (payload) => {
          handlerRef.current(payload.new);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [buildingId]);
}

// ── Disputes Realtime ───────────────────────────────────────────

type DisputeInsertHandler = (dispute: any) => void;
type DisputeUpdateHandler = (dispute: any) => void;

/**
 * Subscribe to dispute inserts/updates for a user.
 * For owners, participantId is the owner's auth user ID (filter by owner_id).
 * For tenants, participantId is the tenant record ID (filter by tenant_id).
 */
export function useDisputesRealtime(
  userId: string | null,
  role: "owner" | "tenant",
  participantId: string | null,
  onDisputeInsert: DisputeInsertHandler,
  onDisputeUpdate: DisputeUpdateHandler,
) {
  const insertRef = useRef(onDisputeInsert);
  const updateRef = useRef(onDisputeUpdate);
  insertRef.current = onDisputeInsert;
  updateRef.current = onDisputeUpdate;

  useEffect(() => {
    if (!userId || !participantId) return;

    const filterColumn = role === "owner" ? "owner_id" : "tenant_id";

    const channel = supabase
      .channel(`realtime:disputes:user:${userId}:${role}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "disputes",
          filter: `${filterColumn}=eq.${participantId}`,
        },
        (payload) => {
          insertRef.current(payload.new);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "disputes",
          filter: `${filterColumn}=eq.${participantId}`,
        },
        (payload) => {
          updateRef.current(payload.new);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, role, participantId]);
}

// ── Dispute Messages Realtime ───────────────────────────────────

type DisputeMessageInsertHandler = (message: any) => void;
type DisputeMessageUpdateHandler = (message: any) => void;

/** Subscribe to new messages and read-receipt updates for a single dispute. */
export function useDisputeMessagesRealtime(
  disputeId: string | null,
  onMessageInsert: DisputeMessageInsertHandler,
  onMessageUpdate: DisputeMessageUpdateHandler,
) {
  const insertRef = useRef(onMessageInsert);
  const updateRef = useRef(onMessageUpdate);
  insertRef.current = onMessageInsert;
  updateRef.current = onMessageUpdate;

  useEffect(() => {
    if (!disputeId) return;

    const channel = supabase
      .channel(`realtime:dispute:${disputeId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "dispute_messages",
          filter: `dispute_id=eq.${disputeId}`,
        },
        (payload) => {
          const msg = payload.new as any;
          insertRef.current(msg);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "dispute_messages",
          filter: `dispute_id=eq.${disputeId}`,
        },
        (payload) => {
          const msg = payload.new as any;
          updateRef.current(msg);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [disputeId]);
}
