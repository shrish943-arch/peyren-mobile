-- Migration: Add owner–tenant messaging tables (conversations + messages)
-- Production schema has no messages/conversations tables yet.
-- Conversations are keyed by tenancy_id to guarantee tenancy isolation.
-- All participant IDs are derived server-side from tenancy records; never trusted from the client.

-- 1. conversations table
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate conversations for the same tenancy
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_tenancy_unique
ON public.conversations(tenancy_id);

-- Indexes for conversation list queries
CREATE INDEX IF NOT EXISTS idx_conversations_owner_id ON public.conversations(owner_id);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_id ON public.conversations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON public.conversations(updated_at DESC);

-- 2. messages table
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ NULL
);

-- Indexes for message history, pagination, and unread queries
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at
ON public.messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_read_at ON public.messages(read_at);

-- 3. Enable RLS
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- 4. Conversations policies (SELECT only — no INSERT/UPDATE/UPDATE policies on the table)

-- Tenants can view only their own conversations
DROP POLICY IF EXISTS "Tenants can view their own conversations" ON public.conversations;
CREATE POLICY "Tenants can view their own conversations"
ON public.conversations
FOR SELECT
TO authenticated
USING (tenant_id = auth.uid());

-- Owners can view conversations for their own properties
DROP POLICY IF EXISTS "Owners can view conversations for their properties" ON public.conversations;
CREATE POLICY "Owners can view conversations for their properties"
ON public.conversations
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = conversations.building_id
        AND b.owner_id = auth.uid()
    )
);

-- 5. Messages policies

-- Tenants can view messages in their own conversations
DROP POLICY IF EXISTS "Tenants can view messages in their conversations" ON public.messages;
CREATE POLICY "Tenants can view messages in their conversations"
ON public.messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.conversation_id
        AND c.tenant_id = auth.uid()
    )
);

-- Owners can view messages in conversations for their properties
DROP POLICY IF EXISTS "Owners can view messages in their conversations" ON public.messages;
CREATE POLICY "Owners can view messages in their conversations"
ON public.messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.conversations c
        JOIN public.buildings b ON b.id = c.building_id
        WHERE c.id = messages.conversation_id
        AND b.owner_id = auth.uid()
    )
);

-- No UPDATE policy on messages: read receipts go through a SECURITY DEFINER RPC.

-- Messages INSERT policy: validates sender authorization and message content server-side.
DROP POLICY IF EXISTS "Participants can send messages in their own conversations" ON public.messages;
CREATE POLICY "Participants can send messages in their own conversations"
ON public.messages
FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.conversation_id
        AND (
            c.tenant_id = auth.uid()
            OR c.owner_id = auth.uid()
        )
    )
);

-- 6. SECURITY DEFINER RPC: get_or_create_conversation_for_tenancy
-- Derives all participant IDs from the tenancy record; never trusts client-supplied IDs.
CREATE OR REPLACE FUNCTION public.get_or_create_conversation_for_tenancy(p_tenancy_id uuid)
RETURNS TABLE (
    id uuid,
    tenancy_id uuid,
    building_id uuid,
    owner_id uuid,
    tenant_id uuid,
    created_at timestamptz,
    updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant_auth_id uuid;
    v_owner_id uuid;
    v_building_id uuid;
    v_existing_id uuid;
BEGIN
    -- Require the tenancy to exist
    SELECT t.tenant_id, t.building_id
    INTO v_tenant_auth_id, v_building_id
    FROM public.tenancies t
    WHERE t.id = p_tenancy_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tenancy not found';
    END IF;

    -- Resolve tenant's auth_user_id from the tenants table
    SELECT tn.auth_user_id
    INTO v_tenant_auth_id
    FROM public.tenants tn
    WHERE tn.id = v_tenant_auth_id;

    IF v_tenant_auth_id IS NULL THEN
        RAISE EXCEPTION 'Tenant auth user not found';
    END IF;

    -- Resolve building owner_id
    SELECT b.owner_id
    INTO v_owner_id
    FROM public.buildings b
    WHERE b.id = v_building_id;

    IF v_owner_id IS NULL THEN
        RAISE EXCEPTION 'Building owner not found';
    END IF;

    -- Verify caller is either the tenant or the owner
    IF auth.uid() IS DISTINCT FROM v_tenant_auth_id AND auth.uid() IS DISTINCT FROM v_owner_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this tenancy';
    END IF;

    -- Concurrency-safe: try to insert, and if another request created it first,
-- return the existing conversation instead of throwing a unique-constraint error.
    BEGIN
        RETURN QUERY
        INSERT INTO public.conversations (tenancy_id, building_id, owner_id, tenant_id)
        VALUES (p_tenancy_id, v_building_id, v_owner_id, v_tenant_auth_id)
        ON CONFLICT (tenancy_id) DO NOTHING
        RETURNING id, tenancy_id, building_id, owner_id, tenant_id, created_at, updated_at;

        IF NOT FOUND THEN
            -- Another request created the conversation first; return it.
            RETURN QUERY
            SELECT id, tenancy_id, building_id, owner_id, tenant_id, created_at, updated_at
            FROM public.conversations
            WHERE tenancy_id = p_tenancy_id
            LIMIT 1;
        END IF;
    END;
END;
$$;

-- Revoke from PUBLIC and anon; grant only to authenticated
REVOKE ALL ON FUNCTION public.get_or_create_conversation_for_tenancy(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_or_create_conversation_for_tenancy(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_conversation_for_tenancy(uuid) TO authenticated;

-- 7. SECURITY DEFINER RPC: mark_conversation_messages_read
-- Updates only eligible incoming messages whose read_at IS NULL.
-- Never allows changing content, sender_id, conversation_id, or created_at.
CREATE OR REPLACE FUNCTION public.mark_conversation_messages_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid uuid;
    v_is_tenant boolean;
    v_is_owner boolean;
BEGIN
    -- Explicitly reject unauthenticated callers
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    -- Determine if caller is the tenant or owner of this conversation
    SELECT
        (c.tenant_id = v_caller_uid),
        (c.owner_id = v_caller_uid)
    INTO v_is_tenant, v_is_owner
    FROM public.conversations c
    WHERE c.id = p_conversation_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;

    IF NOT (v_is_tenant OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this conversation';
    END IF;

    -- Update only incoming messages (not sent by the caller) whose read_at IS NULL.
    -- Only the read_at column is modified; content, sender_id, conversation_id, created_at are untouched.
    UPDATE public.messages
    SET read_at = NOW()
    WHERE conversation_id = p_conversation_id
      AND read_at IS NULL
      AND sender_id <> v_caller_uid;
END;
$$;

-- Revoke from PUBLIC and anon; grant only to authenticated
REVOKE ALL ON FUNCTION public.mark_conversation_messages_read(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_conversation_messages_read(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_conversation_messages_read(uuid) TO authenticated;

-- Revoke all table access; grant only what authenticated needs via RLS
REVOKE ALL ON TABLE public.conversations, public.messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.conversations TO authenticated;
GRANT SELECT, INSERT ON TABLE public.messages TO authenticated;

-- 8. Realtime: enable replication for realtime subscriptions
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
