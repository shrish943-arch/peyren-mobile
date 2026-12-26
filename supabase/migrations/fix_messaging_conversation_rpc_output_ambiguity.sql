-- Migration: Fix get_or_create_conversation_for_tenancy output ambiguity
-- Production database uses a corrected function returning SETOF public.conversations.
-- This migration drops and recreates the RPC with the corrected signature.
-- Do not apply to production again; it has already been applied there.

-- Ensure the unique constraint exists (reusing the existing index when possible)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'conversations_tenancy_id_key'
          AND conrelid = 'public.conversations'::regclass
    ) THEN
        ALTER TABLE public.conversations
            ADD CONSTRAINT conversations_tenancy_id_key UNIQUE (tenancy_id);
    END IF;
END $$;

-- Drop and recreate get_or_create_conversation_for_tenancy returning SETOF public.conversations
DROP FUNCTION IF EXISTS public.get_or_create_conversation_for_tenancy(uuid);

CREATE OR REPLACE FUNCTION public.get_or_create_conversation_for_tenancy(p_tenancy_id uuid)
RETURNS SETOF public.conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenancy_record public.tenancies%ROWTYPE;
    v_tenant_auth_id uuid;
    v_owner_id uuid;
    v_building_id uuid;
BEGIN
    -- Require the tenancy to exist
    SELECT *
    INTO v_tenancy_record
    FROM public.tenancies t
    WHERE t.id = p_tenancy_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tenancy not found';
    END IF;

    -- Resolve tenant's auth_user_id from the tenants table (separate variable from tenancy record ID)
    SELECT tn.auth_user_id
    INTO v_tenant_auth_id
    FROM public.tenants tn
    WHERE tn.id = v_tenancy_record.tenant_id;

    IF v_tenant_auth_id IS NULL THEN
        RAISE EXCEPTION 'Tenant auth user not found';
    END IF;

    -- Resolve building owner_id
    SELECT b.owner_id
    INTO v_owner_id
    FROM public.buildings b
    WHERE b.id = v_tenancy_record.building_id;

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
        VALUES (p_tenancy_id, v_tenancy_record.building_id, v_owner_id, v_tenant_auth_id)
        ON CONFLICT ON CONSTRAINT conversations_tenancy_id_key DO NOTHING
        RETURNING *;

        IF NOT FOUND THEN
            -- Another request created the conversation first; return it.
            RETURN QUERY
            SELECT *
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
