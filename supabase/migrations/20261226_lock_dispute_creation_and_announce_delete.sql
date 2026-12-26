-- Migration: Lock dispute creation to RPC-only and grant announcement DELETE
-- 1. Drop the "Participants can create disputes" INSERT policy on public.disputes
-- 2. Revoke direct INSERT privilege on public.disputes from authenticated
-- 3. Grant DELETE on public.announcements to authenticated
-- 4. Preserve the existing "Owners can delete their own announcements" RLS policy
-- Forward-only migration; safe to run once. Does not modify data.

-- ---------------------------------------------------------------------------
-- 1. Disputes: enforce RPC-only creation
-- ---------------------------------------------------------------------------

-- Remove the client-side INSERT policy. Disputes can now only be created
-- through the SECURITY DEFINER public.create_dispute(UUID, TEXT) RPC,
-- which performs server-side participant authorization, active-tenancy
-- validation, and duplicate-open-dispute prevention.
DROP POLICY IF EXISTS "Participants can create disputes" ON public.disputes;

-- Revoke direct INSERT privilege so authenticated clients cannot bypass the RPC.
-- SELECT is preserved so owners and tenants can still read their disputes.
REVOKE INSERT ON TABLE public.disputes FROM authenticated;

-- ---------------------------------------------------------------------------
-- 2. Announcements: grant DELETE to authenticated (RLS enforces owner-only)
-- ---------------------------------------------------------------------------

-- Grant DELETE privilege. The existing RLS policy
-- "Owners can delete their own announcements" restricts actual deletion to
-- the announcement's owner who also owns the building. Tenants cannot delete
-- because their auth.uid() will not match announcements.owner_id.
GRANT DELETE ON TABLE public.announcements TO authenticated;
