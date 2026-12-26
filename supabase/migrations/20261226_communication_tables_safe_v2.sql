-- Peyren communication schema (safe forward migration)
-- IMPORTANT:
--   * Does not drop, truncate, or recreate any existing table.
--   * Leaves legacy conversations/messages untouched.
--   * Creates announcements, disputes, and temporary Help support tables.
--   * Help replies from Peyren Support are sent by authenticated users provisioned
--     in public.support_agents (never by a fabricated auth.users UUID).
--
-- Apply only to the Rentflow3 project after reviewing this migration.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Announcements: permanent, building-scoped, owner -> tenants, read-only
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE RESTRICT,
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    title text NOT NULL,
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT announcements_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT announcements_content_nonempty CHECK (length(trim(content)) > 0),
    CONSTRAINT announcements_content_length CHECK (length(content) <= 2000)
);

CREATE INDEX IF NOT EXISTS idx_announcements_building_created
    ON public.announcements(building_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_announcements_owner
    ON public.announcements(owner_id);

-- ---------------------------------------------------------------------------
-- 2. Disputes: created only on demand; one open dispute per tenancy
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.disputes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenancy_id uuid NOT NULL REFERENCES public.tenancies(id) ON DELETE RESTRICT,
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE RESTRICT,
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
    title text NOT NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT disputes_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT disputes_title_length CHECK (length(title) <= 200)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_disputes_tenancy_open_unique
    ON public.disputes(tenancy_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_disputes_owner_updated
    ON public.disputes(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_disputes_tenant_updated
    ON public.disputes(tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_disputes_building
    ON public.disputes(building_id);

CREATE TABLE IF NOT EXISTS public.dispute_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id uuid NOT NULL REFERENCES public.disputes(id) ON DELETE CASCADE,
    sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    CONSTRAINT dispute_messages_content_nonempty CHECK (length(trim(content)) > 0),
    CONSTRAINT dispute_messages_content_length CHECK (length(content) <= 2000)
);

CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute_created
    ON public.dispute_messages(dispute_id, created_at);
CREATE INDEX IF NOT EXISTS idx_dispute_messages_unread
    ON public.dispute_messages(dispute_id, read_at) WHERE read_at IS NULL;

-- ---------------------------------------------------------------------------
-- 3. Help: temporary user <-> Peyren Support sessions
-- ---------------------------------------------------------------------------

-- Support agents are real authenticated accounts, not a made-up UUID.
-- Provision trusted support accounts by inserting their auth.users id here.
CREATE TABLE IF NOT EXISTS public.support_agents (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.help_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
    ended_at timestamptz,
    ended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT help_sessions_end_state CHECK (
        (status = 'active' AND ended_at IS NULL)
        OR (status = 'ended' AND ended_at IS NOT NULL)
    )
);

-- One active temporary support session per user, regardless of building.
CREATE UNIQUE INDEX IF NOT EXISTS idx_help_sessions_one_active_per_user
    ON public.help_sessions(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_help_sessions_user_created
    ON public.help_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_help_sessions_status
    ON public.help_sessions(status);

CREATE TABLE IF NOT EXISTS public.help_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.help_sessions(id) ON DELETE CASCADE,
    sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    CONSTRAINT help_messages_content_nonempty CHECK (length(trim(content)) > 0),
    CONSTRAINT help_messages_content_length CHECK (length(content) <= 2000)
);

CREATE INDEX IF NOT EXISTS idx_help_messages_session_created
    ON public.help_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_help_messages_unread
    ON public.help_messages(session_id, read_at) WHERE read_at IS NULL;

-- ---------------------------------------------------------------------------
-- 4. Support-agent helper and RLS
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_peyren_support_agent()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.support_agents AS sa
        WHERE sa.user_id = auth.uid()
    );
$function$;

REVOKE ALL ON FUNCTION public.is_peyren_support_agent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_peyren_support_agent() TO authenticated;

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_messages ENABLE ROW LEVEL SECURITY;

-- Announcements
DROP POLICY IF EXISTS "Tenants can view announcements for their building" ON public.announcements;
CREATE POLICY "Tenants can view announcements for their building"
ON public.announcements FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tenancies AS t
        JOIN public.tenants AS tn ON tn.id = t.tenant_id
        WHERE t.building_id = announcements.building_id
          AND t.status = 'active'
          AND t.move_out_date IS NULL
          AND tn.auth_user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Owners can view announcements for their buildings" ON public.announcements;
CREATE POLICY "Owners can view announcements for their buildings"
ON public.announcements FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.buildings AS b
        WHERE b.id = announcements.building_id
          AND b.owner_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Owners can insert announcements for their buildings" ON public.announcements;
CREATE POLICY "Owners can insert announcements for their buildings"
ON public.announcements FOR INSERT TO authenticated
WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.buildings AS b
        WHERE b.id = announcements.building_id
          AND b.owner_id = auth.uid()
    )
    AND length(trim(title)) > 0
    AND length(trim(content)) > 0
    AND length(content) <= 2000
);

-- Disputes: tenant identity is public.tenants.id, not auth.users.id.
DROP POLICY IF EXISTS "Tenants can view their own disputes" ON public.disputes;
CREATE POLICY "Tenants can view their own disputes"
ON public.disputes FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.tenants AS tn
        WHERE tn.id = disputes.tenant_id
          AND tn.auth_user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Owners can view disputes for their properties" ON public.disputes;
CREATE POLICY "Owners can view disputes for their properties"
ON public.disputes FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.buildings AS b
        WHERE b.id = disputes.building_id
          AND b.owner_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Participants can insert disputes" ON public.disputes;
CREATE POLICY "Participants can insert disputes"
ON public.disputes FOR INSERT TO authenticated
WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.tenancies AS t
        JOIN public.tenants AS tn ON tn.id = t.tenant_id
        JOIN public.buildings AS b ON b.id = t.building_id
        WHERE t.id = disputes.tenancy_id
          AND t.building_id = disputes.building_id
          AND t.tenant_id = disputes.tenant_id
          AND b.owner_id = disputes.owner_id
          AND (
              (tn.auth_user_id = auth.uid())
              OR (b.owner_id = auth.uid())
          )
    )
);

-- The INSERT policy above must allow either participant while requiring all
-- tenancy/owner/tenant identifiers to match the same tenancy.
DROP POLICY IF EXISTS "Participants can create disputes" ON public.disputes;
CREATE POLICY "Participants can create disputes"
ON public.disputes FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.tenancies AS t
        JOIN public.tenants AS tn ON tn.id = t.tenant_id
        JOIN public.buildings AS b ON b.id = t.building_id
        WHERE t.id = disputes.tenancy_id
          AND t.building_id = disputes.building_id
          AND t.tenant_id = disputes.tenant_id
          AND b.owner_id = disputes.owner_id
          AND t.status = 'active'
          AND t.move_out_date IS NULL
          AND (auth.uid() = b.owner_id OR auth.uid() = tn.auth_user_id)
    )
    AND length(trim(title)) > 0
    AND length(title) <= 200
);

DROP POLICY IF EXISTS "Tenants can view messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Tenants can view messages in their disputes"
ON public.dispute_messages FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.disputes AS d
        JOIN public.tenants AS tn ON tn.id = d.tenant_id
        WHERE d.id = dispute_messages.dispute_id
          AND tn.auth_user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Owners can view messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Owners can view messages in their disputes"
ON public.dispute_messages FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.disputes AS d
        WHERE d.id = dispute_messages.dispute_id
          AND d.owner_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Participants can send messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Participants can send messages in their disputes"
ON public.dispute_messages FOR INSERT TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1
        FROM public.disputes AS d
        JOIN public.tenants AS tn ON tn.id = d.tenant_id
        WHERE d.id = dispute_messages.dispute_id
          AND (d.owner_id = auth.uid() OR tn.auth_user_id = auth.uid())
    )
);

-- Support agent membership is private; a user can only inspect their own row.
DROP POLICY IF EXISTS "Support agents can view own membership" ON public.support_agents;
CREATE POLICY "Support agents can view own membership"
ON public.support_agents FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- Help sessions: user can start/read their session; support agents can read/reply.
DROP POLICY IF EXISTS "Users can view their own help sessions" ON public.help_sessions;
CREATE POLICY "Users can view their own help sessions"
ON public.help_sessions FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_peyren_support_agent());

DROP POLICY IF EXISTS "Users can insert help sessions" ON public.help_sessions;
CREATE POLICY "Users can insert help sessions"
ON public.help_sessions FOR INSERT TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.buildings AS b
        WHERE b.id = help_sessions.building_id
          AND (
              b.owner_id = auth.uid()
              OR EXISTS (
                  SELECT 1
                  FROM public.tenancies AS t
                  JOIN public.tenants AS tn ON tn.id = t.tenant_id
                  WHERE t.building_id = b.id
                    AND t.status = 'active'
                    AND t.move_out_date IS NULL
                    AND tn.auth_user_id = auth.uid()
              )
          )
    )
);

DROP POLICY IF EXISTS "Support agents can update help sessions" ON public.help_sessions;
CREATE POLICY "Support agents can update help sessions"
ON public.help_sessions FOR UPDATE TO authenticated
USING (public.is_peyren_support_agent())
WITH CHECK (public.is_peyren_support_agent());

-- Help messages: only the user or an authenticated, provisioned support agent.
DROP POLICY IF EXISTS "Users and support can view help messages" ON public.help_messages;
CREATE POLICY "Users and support can view help messages"
ON public.help_messages FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.help_sessions AS s
        WHERE s.id = help_messages.session_id
          AND (s.user_id = auth.uid() OR public.is_peyren_support_agent())
    )
);

DROP POLICY IF EXISTS "Users and support can send help messages" ON public.help_messages;
CREATE POLICY "Users and support can send help messages"
ON public.help_messages FOR INSERT TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1 FROM public.help_sessions AS s
        WHERE s.id = help_messages.session_id
          AND s.status = 'active'
          AND (s.user_id = auth.uid() OR public.is_peyren_support_agent())
    )
);

-- ---------------------------------------------------------------------------
-- 5. RPCs: end temporary Help session and mark incoming messages read
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.end_help_session(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid;
    v_status text;
    v_is_support boolean;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    SELECT s.user_id, s.status
      INTO v_user_id, v_status
    FROM public.help_sessions AS s
    WHERE s.id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;

    v_is_support := public.is_peyren_support_agent();
    IF auth.uid() IS DISTINCT FROM v_user_id AND NOT v_is_support THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;
    IF v_status <> 'active' THEN
        RAISE EXCEPTION 'Help session is already ended';
    END IF;

    UPDATE public.help_sessions
       SET status = 'ended',
           ended_at = now(),
           ended_by = auth.uid(),
           updated_at = now()
     WHERE id = p_session_id;

    -- Message content is intentionally ephemeral.
    DELETE FROM public.help_messages WHERE session_id = p_session_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.end_help_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_help_session(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_help_messages_read(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    SELECT s.user_id INTO v_user_id
    FROM public.help_sessions AS s
    WHERE s.id = p_session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Help session not found';
    END IF;
    IF auth.uid() IS DISTINCT FROM v_user_id
       AND NOT public.is_peyren_support_agent() THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    UPDATE public.help_messages
       SET read_at = now()
     WHERE session_id = p_session_id
       AND read_at IS NULL
       AND sender_id <> auth.uid();
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_help_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_help_messages_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_dispute_messages_read(p_dispute_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_owner_id uuid;
    v_tenant_auth_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    SELECT d.owner_id, tn.auth_user_id
      INTO v_owner_id, v_tenant_auth_id
    FROM public.disputes AS d
    JOIN public.tenants AS tn ON tn.id = d.tenant_id
    WHERE d.id = p_dispute_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Dispute not found';
    END IF;
    IF auth.uid() IS DISTINCT FROM v_owner_id
       AND auth.uid() IS DISTINCT FROM v_tenant_auth_id THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    UPDATE public.dispute_messages
       SET read_at = now()
     WHERE dispute_id = p_dispute_id
       AND read_at IS NULL
       AND sender_id <> auth.uid();
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_dispute_messages_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_dispute_messages_read(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Least-privilege grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE
    public.announcements,
    public.disputes,
    public.dispute_messages,
    public.support_agents,
    public.help_sessions,
    public.help_messages
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON TABLE public.announcements TO authenticated;
GRANT SELECT, INSERT ON TABLE public.disputes TO authenticated;
GRANT SELECT, INSERT ON TABLE public.dispute_messages TO authenticated;
GRANT SELECT ON TABLE public.support_agents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.help_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.help_messages TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Realtime: idempotently add communication tables to publication
-- ---------------------------------------------------------------------------

DO $publication$
DECLARE
    v_table text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        RAISE NOTICE 'supabase_realtime publication does not exist; skipping publication additions';
        RETURN;
    END IF;

    FOREACH v_table IN ARRAY ARRAY[
        'announcements',
        'disputes',
        'dispute_messages',
        'help_sessions',
        'help_messages'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = v_table
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
        END IF;
    END LOOP;
END;
$publication$;

COMMIT;

-- Operational note:
-- Add each trusted Peyren Support operator to public.support_agents using that
-- operator's real auth.users UUID. Do not insert a fabricated support UUID.
-- Help attachments are not represented in the current mobile Help message
-- schema. If attachments are added later, deletion from Supabase Storage must
-- be performed by a trusted server-side cleanup process when a session ends.
