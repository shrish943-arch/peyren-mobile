-- Migration: Fix communication tables for correct tenant identity and help session design
-- Fixes:
--   1. disputes.tenant_id references tenants.id (not auth.users(id))
--   2. Help sessions are user <-> Peyren Support (not owner <-> tenant)
--   3. Add mark_dispute_messages_read RPC
--   4. Correct RLS policies for tenant identity via tenants.auth_user_id
--   5. Fix end_help_session and mark_help_messages_read for user+support model

-- ---------------------------------------------------------------------------
-- 1. Fix disputes table: tenant_id references tenants.id, not auth.users(id)
-- ---------------------------------------------------------------------------

-- Drop and recreate disputes table with correct FK
DROP TABLE IF EXISTS public.dispute_messages CASCADE;
DROP TABLE IF EXISTS public.disputes CASCADE;

CREATE TABLE public.disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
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

CREATE TABLE public.dispute_messages (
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

-- ---------------------------------------------------------------------------
-- 2. Redesign help_sessions for user <-> Peyren Support model
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS public.help_messages CASCADE;
DROP TABLE IF EXISTS public.help_sessions CASCADE;

-- Fixed support identity (Peyren Support system account)
-- This UUID is a system constant, not an auth.users row.
-- It is used only as a logical participant identifier in help sessions.
CREATE TABLE public.help_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    support_user_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    building_id UUID NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
    ended_at TIMESTAMPTZ NULL,
    ended_by UUID NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only one active help session per user per building
CREATE UNIQUE INDEX IF NOT EXISTS idx_help_sessions_user_active_unique
ON public.help_sessions(user_id, building_id)
WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_help_sessions_user_id ON public.help_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_help_sessions_building_id ON public.help_sessions(building_id);
CREATE INDEX IF NOT EXISTS idx_help_sessions_status ON public.help_sessions(status);

CREATE TABLE public.help_messages (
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

-- ---------------------------------------------------------------------------
-- 3. Enable RLS on all tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_messages ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 4. Announcements policies (unchanged from previous migration)
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 5. Disputes policies (corrected tenant identity via tenants table)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Tenants can view their own disputes" ON public.disputes;
CREATE POLICY "Tenants can view their own disputes"
ON public.disputes
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.tenants tn
        WHERE tn.id = disputes.tenant_id
          AND tn.auth_user_id = auth.uid()
    )
);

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

DROP POLICY IF EXISTS "Participants can insert disputes" ON public.disputes;
CREATE POLICY "Participants can insert disputes"
ON public.disputes
FOR INSERT
TO authenticated
WITH CHECK (
    (owner_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.tenants tn
        WHERE tn.id = disputes.tenant_id
          AND tn.auth_user_id = auth.uid()
    ))
    AND EXISTS (
        SELECT 1 FROM public.tenancies t
        WHERE t.id = disputes.tenancy_id
          AND t.building_id = disputes.building_id
          AND (
              EXISTS (
                  SELECT 1 FROM public.tenants tn
                  WHERE tn.id = t.tenant_id
                    AND tn.auth_user_id = auth.uid()
              )
              OR EXISTS (
                  SELECT 1 FROM public.buildings b
                  WHERE b.id = t.building_id AND b.owner_id = auth.uid()
              )
          )
    )
    AND length(trim(title)) > 0
    AND length(title) <= 200
);

-- ---------------------------------------------------------------------------
-- 6. Dispute messages policies (corrected tenant identity)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Tenants can view messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Tenants can view messages in their disputes"
ON public.dispute_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.disputes d
        JOIN public.tenants tn ON tn.id = d.tenant_id
        WHERE d.id = dispute_messages.dispute_id
          AND tn.auth_user_id = auth.uid()
    )
);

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
        AND (
            d.owner_id = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.tenants tn
                WHERE tn.id = d.tenant_id
                  AND tn.auth_user_id = auth.uid()
            )
        )
    )
);

-- ---------------------------------------------------------------------------
-- 7. Help sessions policies (user <-> Peyren Support model)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Participants can view their own help sessions" ON public.help_sessions;
CREATE POLICY "Users can view their own help sessions"
ON public.help_sessions
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Participants can insert help sessions" ON public.help_sessions;
CREATE POLICY "Users can insert help sessions"
ON public.help_sessions
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = help_sessions.building_id
    )
);

-- ---------------------------------------------------------------------------
-- 8. Help messages policies (user <-> Peyren Support model)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Participants can view messages in their help sessions" ON public.help_messages;
CREATE POLICY "Users can view messages in their help sessions"
ON public.help_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.help_sessions s
        WHERE s.id = help_messages.session_id
        AND s.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Participants can send messages in their help sessions" ON public.help_messages;
CREATE POLICY "Users can send messages in their help sessions"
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
        AND s.user_id = auth.uid()
        AND s.status = 'active'
    )
);

-- ---------------------------------------------------------------------------
-- 9. SECURITY DEFINER RPC: end_help_session
-- Ends a help session, deletes messages, retains minimal metadata.
-- Only the session's user (auth.uid() = user_id) can end it from the mobile app.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.end_help_session(p_session_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_session_user_id UUID;
    v_session_status TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    -- Lock and validate the help session
    SELECT user_id, status
    INTO v_session_user_id, v_session_status
    FROM public.help_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;

    -- Verify caller is the session's user
    IF v_caller_uid IS DISTINCT FROM v_session_user_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not the user of this help session';
    END IF;

    -- Only end if still active
    IF v_session_status <> 'active' THEN
        RAISE EXCEPTION 'Help session is already ended';
    END IF;

    UPDATE public.help_sessions
    SET status = 'ended',
        ended_at = NOW(),
        ended_by = v_caller_uid,
        updated_at = NOW()
    WHERE id = p_session_id;

    -- Delete all help messages for this session
    DELETE FROM public.help_messages
    WHERE session_id = p_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.end_help_session(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_help_session(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. SECURITY DEFINER RPC: mark_help_messages_read
-- Updates only incoming help messages whose read_at IS NULL.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_help_messages_read(p_session_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_session_user_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    SELECT s.user_id
    INTO v_session_user_id
    FROM public.help_sessions s
    WHERE s.id = p_session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;

    IF v_caller_uid IS DISTINCT FROM v_session_user_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not the user of this help session';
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

-- ---------------------------------------------------------------------------
-- 11. SECURITY DEFINER RPC: mark_dispute_messages_read
-- Updates only incoming dispute messages whose read_at IS NULL.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_dispute_messages_read(p_dispute_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_dispute_owner_id UUID;
    v_dispute_tenant_id UUID;
    v_tenant_auth_user_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    -- Lock and validate the dispute
    SELECT d.owner_id, d.tenant_id, tn.auth_user_id
    INTO v_dispute_owner_id, v_dispute_tenant_id, v_tenant_auth_user_id
    FROM public.disputes d
    JOIN public.tenants tn ON tn.id = d.tenant_id
    WHERE d.id = p_dispute_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Dispute not found';
    END IF;

    -- Verify caller is a participant (owner or the tenant's auth user)
    IF v_caller_uid IS DISTINCT FROM v_dispute_owner_id
       AND v_caller_uid IS DISTINCT FROM v_tenant_auth_user_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this dispute';
    END IF;

    -- Mark only incoming messages as read (sender is not the caller)
    UPDATE public.dispute_messages
    SET read_at = NOW()
    WHERE dispute_id = p_dispute_id
      AND read_at IS NULL
      AND sender_id <> v_caller_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_dispute_messages_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_dispute_messages_read(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 12. Revoke all table access; grant only what authenticated needs via RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.announcements, public.disputes, public.dispute_messages, public.help_sessions, public.help_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.announcements TO authenticated;
GRANT SELECT, INSERT ON TABLE public.announcements TO authenticated;
GRANT SELECT ON TABLE public.disputes TO authenticated;
GRANT SELECT, INSERT ON TABLE public.disputes TO authenticated;
GRANT SELECT, INSERT ON TABLE public.dispute_messages TO authenticated;
GRANT SELECT ON TABLE public.help_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.help_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.help_messages TO authenticated;

-- ---------------------------------------------------------------------------
-- 13. Realtime: enable replication for realtime subscriptions
-- ---------------------------------------------------------------------------

ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.disputes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.dispute_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_messages;