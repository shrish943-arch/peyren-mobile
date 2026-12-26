-- Migration: Optimize owner–tenant communication RLS policies
-- Source-file synchronization only; matches the already-applied production migration.
-- Does not modify data. Safe to run once.

-- ---------------------------------------------------------------------------
-- 1. Enable RLS on all communication tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_messages ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2. Announcements policies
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
-- 3. Disputes policies (tenant identity resolved via tenants.auth_user_id)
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
-- 4. Dispute messages policies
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
-- 5. Help sessions policies (user <-> Peyren Support model)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view their own help sessions" ON public.help_sessions;
CREATE POLICY "Users can view their own help sessions"
ON public.help_sessions
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert help sessions" ON public.help_sessions;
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
-- 6. Help messages policies (user <-> Peyren Support model)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view messages in their help sessions" ON public.help_messages;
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

DROP POLICY IF EXISTS "Users can send messages in their help sessions" ON public.help_messages;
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
    )
);

-- ---------------------------------------------------------------------------
-- 7. Revoke all table access; grant only what authenticated needs via RLS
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
-- 8. Realtime: enable replication for realtime subscriptions
-- ---------------------------------------------------------------------------

ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.disputes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.dispute_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.help_messages;
