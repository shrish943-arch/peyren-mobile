-- Migration: Optimize owner–tenant communication RLS policies
-- Source-file synchronization only; matches the already-applied production migration.
-- Does not modify data. Safe to run once.

-- ---------------------------------------------------------------------------
-- 1. Announcements policies (optimized with (SELECT auth.uid()))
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
          AND tn.auth_user_id = (SELECT auth.uid())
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
        AND b.owner_id = (SELECT auth.uid())
    )
);

DROP POLICY IF EXISTS "Owners can insert announcements for their buildings" ON public.announcements;
CREATE POLICY "Owners can insert announcements for their buildings"
ON public.announcements
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = announcements.building_id
        AND b.owner_id = (SELECT auth.uid())
    )
    AND length(trim(title)) > 0
    AND length(trim(content)) > 0
    AND length(content) <= 2000
);

DROP POLICY IF EXISTS "Owners can delete their own announcements" ON public.announcements;
CREATE POLICY "Owners can delete their own announcements"
ON public.announcements
FOR DELETE
TO authenticated
USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = announcements.building_id
        AND b.owner_id = (SELECT auth.uid())
    )
);

-- ---------------------------------------------------------------------------
-- 2. Disputes policies (optimized with (SELECT auth.uid()))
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
          AND tn.auth_user_id = (SELECT auth.uid())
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
        AND b.owner_id = (SELECT auth.uid())
    )
);

-- ---------------------------------------------------------------------------
-- 3. Dispute messages policies (optimized with (SELECT auth.uid()))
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
          AND tn.auth_user_id = (SELECT auth.uid())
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
        AND b.owner_id = (SELECT auth.uid())
    )
);

DROP POLICY IF EXISTS "Participants can send messages in their disputes" ON public.dispute_messages;
CREATE POLICY "Participants can send messages in their disputes"
ON public.dispute_messages
FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND length(trim(content)) > 0
    AND length(content) <= 2000
    AND EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_messages.dispute_id
        AND (
            d.owner_id = (SELECT auth.uid())
            OR EXISTS (
                SELECT 1 FROM public.tenants tn
                WHERE tn.id = d.tenant_id
                  AND tn.auth_user_id = (SELECT auth.uid())
            )
        )
    )
);

-- ---------------------------------------------------------------------------
-- 4. Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_dispute_messages_sender_id
ON public.dispute_messages (sender_id);
