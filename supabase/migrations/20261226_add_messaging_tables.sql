-- Migration: Add owner–tenant messaging tables (conversations + messages)
-- Production schema has no messages/conversations tables yet.
-- Conversations are keyed by tenancy_id to guarantee tenancy isolation.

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

-- Indexes for message history and realtime subscriptions
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at
ON public.messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_read_at ON public.messages(read_at);

-- 3. Enable RLS
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- 4. Conversations policies

-- Tenants can view only their own conversations
DROP POLICY IF EXISTS "Tenants can view their own conversations" ON public.conversations;
CREATE POLICY "Tenants can view their own conversations"
ON public.conversations
FOR SELECT
USING (tenant_id = auth.uid());

-- Owners can view conversations for their own properties
DROP POLICY IF EXISTS "Owners can view conversations for their properties" ON public.conversations;
CREATE POLICY "Owners can view conversations for their properties"
ON public.conversations
FOR SELECT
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
USING (
    EXISTS (
        SELECT 1 FROM public.conversations c
        JOIN public.buildings b ON b.id = c.building_id
        WHERE c.id = messages.conversation_id
        AND b.owner_id = auth.uid()
    )
);

-- Tenants can send messages only in their own conversations
DROP POLICY IF EXISTS "Tenants can send messages in their conversations" ON public.messages;
CREATE POLICY "Tenants can send messages in their conversations"
ON public.messages
FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.conversation_id
        AND c.tenant_id = auth.uid()
        AND messages.sender_id = auth.uid()
    )
);

-- Owners can send messages only in conversations for their properties
DROP POLICY IF EXISTS "Owners can send messages in their conversations" ON public.messages;
CREATE POLICY "Owners can send messages in their conversations"
ON public.messages
FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.conversations c
        JOIN public.buildings b ON b.id = c.building_id
        WHERE c.id = messages.conversation_id
        AND b.owner_id = auth.uid()
        AND messages.sender_id = auth.uid()
    )
);

-- Tenants can mark only incoming messages as read
DROP POLICY IF EXISTS "Tenants can mark incoming messages as read" ON public.messages;
CREATE POLICY "Tenants can mark incoming messages as read"
ON public.messages
FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.conversation_id
        AND c.tenant_id = auth.uid()
        AND messages.sender_id <> auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.conversation_id
        AND c.tenant_id = auth.uid()
        AND messages.sender_id <> auth.uid()
    )
);

-- Owners can mark only incoming messages as read
DROP POLICY IF EXISTS "Owners can mark incoming messages as read" ON public.messages;
CREATE POLICY "Owners can mark incoming messages as read"
ON public.messages
FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.conversations c
        JOIN public.buildings b ON b.id = c.building_id
        WHERE c.id = messages.conversation_id
        AND b.owner_id = auth.uid()
        AND messages.sender_id <> auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.conversations c
        JOIN public.buildings b ON b.id = c.building_id
        WHERE c.id = messages.conversation_id
        AND b.owner_id = auth.uid()
        AND messages.sender_id <> auth.uid()
    )
);

-- 6. Realtime: enable replication for realtime subscriptions
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
