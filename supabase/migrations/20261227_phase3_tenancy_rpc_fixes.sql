-- Migration: Phase 3 tenancy RPC fixes (corrected for Rentflow3 schema)
-- Extends owner_move_out_tenancy with p_join_request_id
-- Extends owner_approve_join_request with p_rent_amount
-- Fixes submit_corrected_reading to insert a new corrected reading row
-- instead of overwriting the original monthly reading.
--
-- Schema notes (per actual Rentflow3 database):
--   join_requests: id, tenant_auth_id, building_id, govt_id_url, status, ... (no tenant_id, no request_type)
--   flats: id, floor_id, flat_number, rent_amount, status, ... (no building_id directly; via floors.building_id)
--   tenancies: id, tenant_id, flat_id, building_id, move_in_date, move_out_date, status, owner_id, ...
--   tenants: id, auth_user_id, flat_id, full_name, email, phone, profession, status, ...
--   electricity_meters: id, flat_id, tenancy_id, reading_value, reading_photo_url, submitted_by, submitted_at, reading_type, reading_month, reading_status
--   bills: id, flat_id, tenant_id, month, rent_amount, electricity_charge, units, total_amount, status, is_locked, is_immutable, billing_months_covered, last_billed_reading_id, ...
--   reading_corrections: id, bill_id, original_reading_id, corrected_reading_id, requested_by, reason, status, ...

-- ============================================================
-- 1. owner_move_out_tenancy (UUID, DATE, UUID)
-- ============================================================
CREATE OR REPLACE FUNCTION public.owner_move_out_tenancy(
    p_tenancy_id UUID,
    p_move_out_date DATE,
    p_join_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_tenancy RECORD;
    v_tenant RECORD;
    v_flat RECORD;
    v_request RECORD;
    v_active_count INTEGER;
BEGIN
    -- Require authenticated caller
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthenticated');
    END IF;

    -- Lock and load the tenancy; verify it belongs to the authenticated owner
    SELECT * INTO v_tenancy
    FROM public.tenancies
    WHERE id = p_tenancy_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenancy not found');
    END IF;

    IF v_tenancy.owner_id IS DISTINCT FROM auth.uid() THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Not the owner of this tenancy');
    END IF;

    -- Verify the tenancy is currently active
    IF v_tenancy.status != 'active' OR v_tenancy.move_out_date IS NOT NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenancy is not active');
    END IF;

    -- Lock and load the flat
    SELECT * INTO v_flat
    FROM public.flats
    WHERE id = v_tenancy.flat_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat not found');
    END IF;

    -- Lock and load the tenant
    SELECT * INTO v_tenant
    FROM public.tenants
    WHERE id = v_tenancy.tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenant not found');
    END IF;

    -- Lock and load the move-out request
    SELECT * INTO v_request
    FROM public.join_requests
    WHERE id = p_join_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Move-out request not found');
    END IF;

    -- Verify the request is pending
    IF v_request.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request is not pending');
    END IF;

    -- Verify the request belongs to the same tenant (via auth_user_id)
    IF v_request.tenant_auth_id IS DISTINCT FROM v_tenant.auth_user_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request does not belong to this tenancy tenant');
    END IF;

    -- Verify the request belongs to the same building as the tenancy
    IF v_request.building_id IS DISTINCT FROM v_tenancy.building_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request does not belong to this tenancy building');
    END IF;

    -- Verify the request is genuinely a move-out request (govt_id_url prefix)
    IF v_request.govt_id_url NOT LIKE 'move-out:%' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request is not a move-out request');
    END IF;

    -- Validate move-out date against move-in date
    IF v_tenancy.move_in_date IS NOT NULL AND p_move_out_date < v_tenancy.move_in_date THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Move-out date cannot be before move-in date');
    END IF;

    -- Atomically end the tenancy
    UPDATE public.tenancies
    SET status = 'ended',
        move_out_date = p_move_out_date,
        updated_at = NOW()
    WHERE id = p_tenancy_id;

    -- Set the tenant's flat_id to NULL and status to moved_out
    UPDATE public.tenants
    SET flat_id = NULL,
        status = 'moved_out',
        updated_at = NOW()
    WHERE id = v_tenancy.tenant_id
      AND flat_id = v_tenancy.flat_id;

    -- Vacate the flat only if no other active tenancy occupies it
    SELECT COUNT(*) INTO v_active_count
    FROM public.tenancies
    WHERE flat_id = v_tenancy.flat_id
      AND status = 'active'
      AND move_out_date IS NULL
      AND id != p_tenancy_id;

    IF v_active_count = 0 THEN
        UPDATE public.flats
        SET status = 'vacant',
            updated_at = NOW()
        WHERE id = v_tenancy.flat_id;
    END IF;

    -- Approve the move-out request
    UPDATE public.join_requests
    SET status = 'approved'
    WHERE id = p_join_request_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'tenancy_id', p_tenancy_id,
        'message', 'Move-out completed successfully'
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_move_out_tenancy(UUID, DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_move_out_tenancy(UUID, DATE, UUID) TO authenticated;

-- ============================================================
-- 2. owner_approve_join_request (UUID, UUID, DATE, NUMERIC)
-- ============================================================
CREATE OR REPLACE FUNCTION public.owner_approve_join_request(
    p_join_request_id UUID,
    p_flat_id UUID,
    p_move_in_date DATE,
    p_rent_amount NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_request RECORD;
    v_flat RECORD;
    v_floor RECORD;
    v_building RECORD;
    v_active_tenancy_count INTEGER;
    v_existing_tenant RECORD;
    v_tenant_active_tenancy_count INTEGER;
    v_tenant_id UUID;
    v_tenancy_id UUID;
BEGIN
    -- Require authenticated caller
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthenticated');
    END IF;

    -- Validate rent amount
    IF p_rent_amount IS NULL OR p_rent_amount <= 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Rent must be greater than zero');
    END IF;

    -- Lock and load the join request
    SELECT * INTO v_request
    FROM public.join_requests
    WHERE id = p_join_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Join request not found');
    END IF;

    IF v_request.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Join request is not pending');
    END IF;

    -- Reject move-out requests (govt_id_url starts with move-out:)
    IF v_request.govt_id_url LIKE 'move-out:%' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot approve a move-out request as a join request');
    END IF;

    -- Lock and load the flat
    SELECT * INTO v_flat
    FROM public.flats
    WHERE id = p_flat_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat not found');
    END IF;

    -- Load the floor and building to verify ownership
    SELECT * INTO v_floor
    FROM public.floors
    WHERE id = v_flat.floor_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Floor not found');
    END IF;

    SELECT * INTO v_building
    FROM public.buildings
    WHERE id = v_floor.building_id
      AND owner_id = auth.uid();

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat does not belong to your building or you are not the owner');
    END IF;

    -- Verify the flat has no active tenancy
    SELECT COUNT(*) INTO v_active_tenancy_count
    FROM public.tenancies
    WHERE flat_id = p_flat_id
      AND status = 'active'
      AND move_out_date IS NULL;

    IF v_active_tenancy_count > 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat already has an active tenancy');
    END IF;

    -- Find the tenant using auth_user_id = join_requests.tenant_auth_id
    SELECT * INTO v_existing_tenant
    FROM public.tenants
    WHERE auth_user_id = v_request.tenant_auth_id;

    -- Reject if that tenant already has an active tenancy
    IF v_existing_tenant IS NOT NULL THEN
        SELECT COUNT(*) INTO v_tenant_active_tenancy_count
        FROM public.tenancies
        WHERE tenant_id = v_existing_tenant.id
          AND status = 'active'
          AND move_out_date IS NULL;

        IF v_tenant_active_tenancy_count > 0 THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Tenant already has an active tenancy');
        END IF;

        -- Update the existing tenant row; do not create a duplicate
        UPDATE public.tenants
        SET flat_id = p_flat_id,
            status = 'active',
            updated_at = NOW()
        WHERE id = v_existing_tenant.id;

        v_tenant_id := v_existing_tenant.id;
    ELSE
        -- Create the tenant using the existing request data
        INSERT INTO public.tenants (
            auth_user_id,
            flat_id,
            full_name,
            email,
            phone,
            profession,
            status,
            created_at
        )
        VALUES (
            v_request.tenant_auth_id,
            p_flat_id,
            v_request.full_name,
            v_request.email,
            v_request.phone,
            v_request.profession,
            'active',
            NOW()
        )
        RETURNING id INTO v_tenant_id;
    END IF;

    -- Update the flat's rent amount and set occupied
    UPDATE public.flats
    SET rent_amount = p_rent_amount,
        status = 'occupied',
        updated_at = NOW()
    WHERE id = p_flat_id;

    -- Create the tenancy with ALL required fields including owner_id
    INSERT INTO public.tenancies (
        tenant_id,
        flat_id,
        building_id,
        move_in_date,
        status,
        move_out_date,
        owner_id,
        created_at,
        updated_at
    )
    VALUES (
        v_tenant_id,
        p_flat_id,
        v_building.id,
        p_move_in_date,
        'active',
        NULL,
        auth.uid(),
        NOW(),
        NOW()
    )
    RETURNING id INTO v_tenancy_id;

    -- Approve the join request
    UPDATE public.join_requests
    SET status = 'approved'
    WHERE id = p_join_request_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'tenant_id', v_tenant_id,
        'tenancy_id', v_tenancy_id,
        'message', 'Join request approved successfully'
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_approve_join_request(UUID, UUID, DATE, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_approve_join_request(UUID, UUID, DATE, NUMERIC) TO authenticated;

-- ============================================================
-- 3. submit_corrected_reading (UUID, NUMERIC, TEXT)
-- ============================================================
CREATE OR REPLACE FUNCTION public.submit_corrected_reading(
    p_correction_id UUID,
    p_new_reading_value NUMERIC,
    p_photo_url TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_correction RECORD;
    v_bill RECORD;
    v_tenancy RECORD;
    v_flat RECORD;
    v_building RECORD;
    v_original_reading RECORD;
    v_prev_reading RECORD;
    v_prev_val NUMERIC;
    v_rate NUMERIC;
    v_rent NUMERIC;
    v_units NUMERIC;
    v_charge NUMERIC;
    v_total NUMERIC;
    v_corrected_reading_id UUID;
    v_month TEXT;
    v_photo_exists boolean;
BEGIN
    -- Require authenticated caller
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthenticated');
    END IF;

    -- Lock and validate the pending correction request
    SELECT * INTO v_correction
    FROM public.reading_corrections
    WHERE id = p_correction_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction request not found');
    END IF;

    IF v_correction.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction already processed');
    END IF;

    -- Load the associated bill
    SELECT * INTO v_bill
    FROM public.bills
    WHERE id = v_correction.bill_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill not found');
    END IF;

    -- Reject paid, locked, or immutable bills
    IF v_bill.status = 'paid' OR v_bill.is_locked OR v_bill.is_immutable THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill is paid, locked, or immutable and cannot be modified');
    END IF;

    -- Verify the correction request references that exact original reading and bill
    IF v_correction.original_reading_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction request does not reference an original reading');
    END IF;

    -- Load the original reading referenced by the correction request
    SELECT * INTO v_original_reading
    FROM public.electricity_meters
    WHERE id = v_correction.original_reading_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading not found');
    END IF;

    -- Resolve the tenancy from the original reading's tenancy_id (not an arbitrary active tenancy)
    SELECT * INTO v_tenancy
    FROM public.tenancies
    WHERE id = v_original_reading.tenancy_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenancy not found for the original reading');
    END IF;

    -- Verify the original reading belongs to the exact bill flat
    IF v_original_reading.flat_id IS DISTINCT FROM v_bill.flat_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading does not belong to this bill flat');
    END IF;

    -- Verify the original reading's tenancy matches the bill's tenancy
    IF v_original_reading.tenancy_id IS DISTINCT FROM v_tenancy.id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading does not belong to this tenancy');
    END IF;

    -- Verify the bill's tenant matches the tenancy's tenant
    IF v_bill.tenant_id IS DISTINCT FROM v_tenancy.tenant_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill tenant does not match tenancy tenant');
    END IF;

    -- Verify the bill's flat matches the tenancy's flat
    IF v_bill.flat_id IS DISTINCT FROM v_tenancy.flat_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill flat does not match tenancy flat');
    END IF;

    -- If the bill records a tenancy_id, it must match this tenancy
    IF v_bill.tenancy_id IS NOT NULL AND v_bill.tenancy_id IS DISTINCT FROM v_tenancy.id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill tenancy does not match this tenancy');
    END IF;

    -- Verify the authenticated user is the auth user associated with this tenancy's tenant
    IF v_tenancy.tenant_id IS DISTINCT FROM (
        SELECT tnt.id
        FROM public.tenants tnt
        WHERE tnt.auth_user_id = auth.uid()
        LIMIT 1
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Not the tenant of this tenancy');
    END IF;

    -- Verify the correction request references that exact original reading and bill
    IF v_correction.original_reading_id IS DISTINCT FROM v_original_reading.id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction request does not reference this original reading');
    END IF;

    IF v_correction.bill_id IS DISTINCT FROM v_bill.id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction request does not reference this bill');
    END IF;

    -- Verify reading type is monthly
    IF v_original_reading.reading_type != 'monthly' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading is not a monthly reading');
    END IF;

    -- Validate new reading value
    IF p_new_reading_value IS NULL OR p_new_reading_value < 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid reading value');
    END IF;

    -- Validate photo path: must be in meter-readings bucket under readings/<flat_id>/
    IF p_photo_url IS NULL OR p_photo_url = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Meter photo is required');
    END IF;

    IF p_photo_url NOT LIKE ('readings/' || v_bill.flat_id::TEXT || '/%') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Photo path does not belong to the correct flat folder');
    END IF;

    -- Verify the uploaded photo object actually exists in the meter-readings bucket
    SELECT EXISTS (
        SELECT 1 FROM storage.objects
        WHERE bucket_id = 'meter-readings'
          AND name = p_photo_url
    ) INTO v_photo_exists;

    IF NOT v_photo_exists THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Meter photo object not found in storage');
    END IF;

    -- Load the flat and building for rate calculation
    SELECT * INTO v_flat
    FROM public.flats
    WHERE id = v_bill.flat_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat not found');
    END IF;

    SELECT b.rate_per_unit INTO v_rate
    FROM public.flats f
    JOIN public.floors fl ON f.floor_id = fl.id
    JOIN public.buildings b ON fl.building_id = b.id
    WHERE f.id = v_bill.flat_id;

    v_rate := COALESCE(v_rate, 0);
    v_rent := COALESCE(v_bill.rent_amount, 0);

    -- Get the previous confirmed reading for this tenancy (before the original reading)
    -- Include both the initial baseline and submitted monthly readings.
    -- Scope every candidate to v_tenancy.id; exclude the original reading itself.
    -- For monthly readings: compare reading_month with reading_month only, both non-NULL, candidate earlier.
    -- For an initial baseline with NULL reading_month: compare submitted_at < original.submitted_at,
    --   even when the original monthly reading has a non-NULL reading_month.
    -- For an initial reading with non-NULL reading_month: compare month values when the original also has a non-NULL month.
    SELECT * INTO v_prev_reading
    FROM public.electricity_meters
    WHERE tenancy_id = v_tenancy.id
      AND reading_type IN ('initial', 'monthly')
      AND reading_status = 'submitted'
      AND id <> v_original_reading.id
      AND (
            (reading_month IS NOT NULL AND v_original_reading.reading_month IS NOT NULL AND reading_month < v_original_reading.reading_month)
         OR (reading_type = 'initial' AND reading_month IS NULL AND submitted_at < v_original_reading.submitted_at)
      )
    ORDER BY reading_month DESC NULLS LAST, submitted_at DESC
    LIMIT 1;

    IF v_prev_reading IS NULL THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'No previous confirmed reading found for this tenancy'
        );
    END IF;

    v_prev_val := v_prev_reading.reading_value;

    IF p_new_reading_value < v_prev_val THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'Reading cannot be lower than previous confirmed reading (' || v_prev_val || ' kWh)'
        );
    END IF;

    -- Determine the month for the corrected reading
    v_month := COALESCE(v_original_reading.reading_month, v_bill.month);

    -- Calculate units and charge
    v_units := p_new_reading_value - v_prev_val;
    v_charge := v_units * v_rate;
    v_total := v_rent + v_charge;

    -- Insert a NEW electricity reading row (preserve the original as historical evidence)
    INSERT INTO public.electricity_meters (
        flat_id,
        tenancy_id,
        reading_value,
        reading_photo_url,
        submitted_by,
        submitted_at,
        reading_type,
        reading_month,
        reading_status
    )
    VALUES (
        v_bill.flat_id,
        v_tenancy.id,
        p_new_reading_value,
        p_photo_url,
        auth.uid(),
        NOW(),
        'monthly',
        v_month,
        'submitted'
    )
    RETURNING id INTO v_corrected_reading_id;

    -- Mark the original reading as corrected
    UPDATE public.electricity_meters
    SET reading_status = 'corrected'
    WHERE id = v_correction.original_reading_id;

    -- Update the correction record with the new reading ID and submitted status
    UPDATE public.reading_corrections
    SET corrected_reading_id = v_corrected_reading_id,
        status = 'submitted',
        submitted_at = NOW()
    WHERE id = p_correction_id;

    -- Recalculate the bill using the corrected reading
    UPDATE public.bills
    SET electricity_charge = v_charge,
        total_amount = v_total,
        last_billed_reading_id = v_corrected_reading_id,
        is_locked = TRUE
    WHERE id = v_correction.bill_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'message', 'Corrected reading submitted. Bill recalculated and locked.',
        'reading_id', v_corrected_reading_id,
        'tenancy_id', v_tenancy.id,
        'units_consumed', v_units,
        'electricity_charge', v_charge,
        'total_amount', v_total
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_corrected_reading(UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_corrected_reading(UUID, NUMERIC, TEXT) TO authenticated;
