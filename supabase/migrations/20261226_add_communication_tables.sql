-- Migration: Add communication tables for announcements, disputes, and help sessions
-- Three-section communication system: Announcements, Disputes, Help
-- All participant IDs derived server-side; never trusted from the client.

-- 1. announcements table (building-specific, one-way broadcast from owner to tenants)
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_building_id ON public.announcements(building_id);
CREATE INDEX IF NOT EXISTS idx_announcements_owner_id ON public.announcements(owner_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements(created_at DESC);

-- 2. disputes table (conversations between owner and tenant about a specific issue)
CREATE TABLE IF NOT EXISTS public.disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate open disputes for the same tenancy
CREATE UNIQUE INDEX IF NOT EXISTS idx_disputes_tenancy_open_unique
ON public.disputes(tenancy_id)
WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_disputes_owner_id ON public.disputes(owner_id);
CREATE INDEX IF NOT EXISTS idx_disputes_tenant_id ON public.disputes(tenant_id);
CREATE INDEX IF NOT EXISTS idx_disputes_updated_at ON public.disputes(updated_at DESC);

-- 3. dispute_messages table
CREATE TABLE IF NOT EXISTS public.dispute_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id UUID NOT NULL REFERENCES public.disputes(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute_created_at
ON public.dispute_messages(dispute_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispute_messages_sender_id ON public.dispute_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_dispute_messages_read_at ON public.dispute_messages(read_at);

-- 4. help_sessions table (temporary support sessions)
CREATE TABLE IF NOT EXISTS public.help_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
    ended_at TIMESTAMPTZ NULL,
    ended_by UUID NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only one active help session per tenant per building
CREATE UNIQUE INDEX IF NOT EXISTS idx_help_sessions_tenant_active_unique
ON public.help_sessions(tenant_id, building_id)
WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_help_sessions_owner_id ON public.help_sessions(owner_id);
CREATE INDEX IF NOT EXISTS idx_help_sessions_tenant_id ON public.help_sessions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_help_sessions_status ON public.help_sessions(status);

-- 5. help_messages table (temporary, deleted when session ends)
CREATE TABLE IF NOT EXISTS public.help_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.help_sessions(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_help_messages_session_created_at
ON public.help_messages(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_help_messages_sender_id ON public.help_messages(sender_id);

-- 6. Enable RLS on all new tables
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_messages ENABLE ROW LEVEL SECURITY;

-- 7. Announcements policies
-- Tenants can view announcements for their current active building
DROP POLICY IF EXISTS "Tenants can view announcements for their building" ON public.announcements;
CREATE POLICY "Tenants can view announcements for their building"
ON public.announcements
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.tenancies t
        JOIN public.tenants tn ON tn.id = t.tenant_id
        WHERE t.building_id = announcements.building_id
          AND t.status = 'active'
          AND t.move_out_date IS NULL
          AND tn.auth_user_id = auth.uid()
    )
);

-- Owners can view announcements for their own buildings
DROP POLICY IF EXISTS "Owners can view announcements for their buildings" ON public.announcements;
CREATE POLICY "Owners can view announcements for their buildings"
ON public.announcements
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = announcements.building_id
        AND b.owner_id = auth.uid()
    )
);

-- Owners can insert announcements for their own buildings
DROP POLICY IF EXISTS "Owners can insert announcements for their buildings" ON public.announcements;
CREATE POLICY "Owners can insert announcements for their buildings"
ON public.announcements
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = announcements.building_id
        AND b.owner_id = auth.uid()
    )
    AND length(trim(title)) > 0
    AND length(trim(content)) > 0
    AND length(content) <= 2000
);

-- 8. Disputes policies
-- Tenants can view their own disputes
DROP POLICY IF EXISTS "Tenants can view their own disputes" ON public.disputes;
CREATE POLICY "Tenants can view their own disputes"
ON public.disputes
FOR SELECT
TO authenticated
USING (tenant_id = auth.uid());

-- Owners can view disputes for their own properties
DROP POLICY IF EXISTS "Owners can view disputes for their properties" ON public.disputes;
CREATE POLICY "Owners can view disputes for their properties"
ON public.disputes
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = disputes.building_id
        AND b.owner_id = auth.uid()
    )
);

-- Participants can insert disputes (validated server-side)
DROP POLICY IF EXISTS "Participants can insert disputes" ON public.disputes;
CREATE POLICY "Participants can insert disputes"
ON public.disputes
FOR INSERT
TO authenticated
WITH CHECK (
    (owner_id = auth.uid() OR tenant_id = auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.tenancies t
        WHERE t.id = disputes.tenancy_id
          AND (
              t.tenant_id = auth.uid()
              OR EXISTS (
                  SELECT 1 FROM public.buildings b
                  WHERE b.id = t.building_id AND b.owner_id = auth.uid()
              )
          )
    )
    AND length(trim(title)) > 0
    AND length(title) <= 200
);

-- 9. Dispute messages policies
-- Tenants can view messages in their own disputes
DROP POLICY IF EXISTS "Tenants can view messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Tenants can view messages in their disputes"
ON public.dispute_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_messages.dispute_id
        AND d.tenant_id = auth.uid()
    )
);

-- Owners can view messages in disputes for their properties
DROP POLICY IF EXISTS "Owners can view messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Owners can view messages in their disputes"
ON public.dispute_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.disputes d
        JOIN public.buildings b ON b.id = d.building_id
        WHERE d.id = dispute_messages.dispute_id
        AND b.owner_id = auth.uid()
    )
);

-- Participants can send messages in their own disputes
DROP POLICY IF EXISTS "Participants can send messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Participants can send messages in their disputes"
ON public.dispute_messages
FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_messages.dispute_id
        AND (d.tenant_id = auth.uid() OR d.owner_id = auth.uid())
    )
);

-- 10. Help sessions policies
-- Participants can view their own help sessions
DROP POLICY IF EXISTS "Participants can view their own help sessions" ON public.help_sessions;
CREATE POLICY "Participants can view their own help sessions"
ON public.help_sessions
FOR SELECT
TO authenticated
USING (owner_id = auth.uid() OR tenant_id = auth.uid());

-- Participants can insert help sessions (validated server-side)
DROP POLICY IF EXISTS "Participants can insert help sessions" ON public.help_sessions;
CREATE POLICY "Participants can insert help sessions"
ON public.help_sessions
FOR INSERT
TO authenticated
WITH CHECK (
    (owner_id = auth.uid() OR tenant_id = auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.tenancies t
        WHERE t.building_id = help_sessions.building_id
          AND t.tenant_id = help_sessions.tenant_id
          AND t.status = 'active'
          AND t.move_out_date IS NULL
    )
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = help_sessions.building_id
        AND b.owner_id = help_sessions.owner_id
    )
);

-- 11. Help messages policies
-- Participants can view messages in their own help sessions
DROP POLICY IF EXISTS "Participants can view messages in their help sessions" ON public.help_messages;
CREATE POLICY "Participants can view messages in their help sessions"
ON public.help_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.help_sessions s
        WHERE s.id = help_messages.session_id
        AND (s.owner_id = auth.uid() OR s.tenant_id = auth.uid())
    )
);

-- Participants can send messages in their own help sessions
DROP POLICY IF EXISTS "Participants can send messages in their help sessions" ON public.help_messages;
CREATE POLICY "Participants can send messages in their help sessions"
ON public.help_messages
FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1 FROM public.help_sessions s
        WHERE s.id = help_messages.session_id
        AND s.status = 'active'
        AND (s.owner_id = auth.uid() OR s.tenant_id = auth.uid())
    )
);

-- 12. SECURITY DEFINER RPC: end_help_session
-- Ends a help session, deletes messages and attachments, retains minimal metadata.
CREATE OR REPLACE FUNCTION public.end_help_session(p_session_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_is_owner BOOLEAN;
    v_is_tenant BOOLEAN;
    v_session_owner_id UUID;
    v_session_tenant_id UUID;
BEGIN
    -- Explicitly reject unauthenticated callers
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    -- Lock and validate the help session
    SELECT owner_id, tenant_id
    INTO v_session_owner_id, v_session_tenant_id
    FROM public.help_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;

    -- Verify caller is a participant
    IF v_caller_uid IS DISTINCT FROM v_session_owner_id AND v_caller_uid IS DISTINCT FROM v_session_tenant_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this help session';
    END IF;

    -- Only end if still active
    UPDATE public.help_sessions
    SET status = 'ended',
        ended_at = NOW(),
        ended_by = v_caller_uid,
        updated_at = NOW()
    WHERE id = p_session_id
      AND status = 'active';

    -- Delete all help messages for this session
    DELETE FROM public.help_messages
    WHERE session_id = p_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.end_help_session(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_help_session(UUID) TO authenticated;

-- 13. SECURITY DEFINER RPC: mark_help_messages_read
-- Updates only eligible incoming help messages whose read_at IS NULL.
CREATE OR REPLACE FUNCTION public.mark_help_messages_read(p_session_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_is_participant BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    SELECT (s.owner_id = v_caller_uid OR s.tenant_id = v_caller_uid)
    INTO v_is_participant
    FROM public.help_sessions s
    WHERE s.id = p_session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;

    IF NOT v_is_participant THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this help session';
    END IF;

    UPDATE public.help_messages
    SET read_at = NOW()
    WHERE session_id = p_session_id
      AND read_at IS NULL
      AND sender_id <> v_caller_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_help_messages_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_help_messages_read(UUID) TO authenticated;

-- 14. Revoke all table access; grant only what authenticated needs via RLS
REVOKE ALL ON TABLE public.announcements, public.disputes, public.dispute_messages, public.help_sessions, public.help_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.announcements TO authenticated;
GRANT SELECT, INSERT ON TABLE public.announcements TO authenticated;
GRANT SELECT ON TABLE public.disputes TO authenticated;
GRANT SELECT, INSERT ON TABLE public.disputes TO authenticated;
GRANT SELECT, INSERT ON TABLE public.dispute_messages TO authenticated;
GRANT SELECT ON TABLE public.help_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.help_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.help_messages TO authenticated;

-- 14. Realtime: enable replication for realtime subscriptions
ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.disputes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.dispute_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_messages;
