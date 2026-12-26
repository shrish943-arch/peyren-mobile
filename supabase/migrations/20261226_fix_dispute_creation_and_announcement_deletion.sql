-- Migration: Fix dispute creation authorization and add announcement deletion
-- 1. Add create_dispute SECURITY DEFINER RPC with server-side participant validation
-- 2. Add RLS DELETE policy on announcements (owner-only)
-- Forward-only migration; do not apply to production again if already applied.

-- ---------------------------------------------------------------------------
-- 1. SECURITY DEFINER RPC: create_dispute
-- Creates a dispute for a tenancy with server-side authorization.
-- The caller must be either the building owner or the tenancy's tenant (resolved via tenants.auth_user_id).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_dispute(
    p_tenancy_id UUID,
    p_title TEXT
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_uid UUID;
    v_tenancy_owner_id UUID;
    v_tenancy_tenant_id UUID;
    v_tenant_auth_user_id UUID;
    v_building_id UUID;
    v_dispute_row public.disputes%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated';
    END IF;

    v_caller_uid := auth.uid();

    -- Lock and validate the tenancy
    SELECT t.owner_id, t.tenant_id, t.building_id, tn.auth_user_id
    INTO v_tenancy_owner_id, v_tenancy_tenant_id, v_building_id, v_tenant_auth_user_id
    FROM public.tenancies t
    JOIN public.tenants tn ON tn.id = t.tenant_id
    WHERE t.id = p_tenancy_id
      AND t.status = 'active'
      AND t.move_out_date IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tenancy not found';
    END IF;

    -- Verify caller is a participant: building owner or the tenancy's tenant auth user
    IF v_caller_uid IS DISTINCT FROM v_tenancy_owner_id
       AND v_caller_uid IS DISTINCT FROM v_tenant_auth_user_id THEN
        RAISE EXCEPTION 'Unauthorized: caller is not a participant in this tenancy';
    END IF;

    -- Validate title
    IF length(trim(p_title)) = 0 THEN
        RAISE EXCEPTION 'Title cannot be empty';
    END IF;
    IF length(p_title) > 200 THEN
        RAISE EXCEPTION 'Title too long';
    END IF;

    -- Prevent duplicate open disputes for the same tenancy
    IF EXISTS (
        SELECT 1 FROM public.disputes
        WHERE tenancy_id = p_tenancy_id AND status = 'open'
    ) THEN
        RAISE EXCEPTION 'An open dispute already exists for this tenancy';
    END IF;

    -- Insert the dispute with server-resolved participant IDs
    INSERT INTO public.disputes (
        tenancy_id,
        building_id,
        owner_id,
        tenant_id,
        title,
        status
    )
    VALUES (
        p_tenancy_id,
        v_building_id,
        v_tenancy_owner_id,
        v_tenancy_tenant_id,
        trim(p_title),
        'open'
    )
    RETURNING *
    INTO v_dispute_row;

    RETURN v_dispute_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_dispute(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_dispute(UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. RLS DELETE policy on announcements (owner-only)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Owners can delete their own announcements" ON public.announcements;
CREATE POLICY "Owners can delete their own announcements"
ON public.announcements
FOR DELETE
TO authenticated
USING (
    owner_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.buildings b
        WHERE b.id = announcements.building_id
        AND b.owner_id = auth.uid()
    )
);
