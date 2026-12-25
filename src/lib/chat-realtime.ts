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
