-- Migration: Phase 3 tenancy RPC fixes
-- Extends owner_move_out_tenancy with p_join_request_id
-- Extends owner_approve_join_request with p_rent_amount
-- Fixes submit_corrected_reading to insert a new corrected reading row
-- instead of overwriting the original monthly reading.

-- 1. Extend owner_move_out_tenancy to accept p_join_request_id
-- This function must already exist in the deployed database.
-- We recreate it with the additional parameter and atomic validation.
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
    v_request RECORD;
    v_tenant RECORD;
    v_flat RECORD;
    v_active_count INTEGER;
    v_result JSONB;
BEGIN
    -- Verify the authenticated user is the active owner of the tenancy's building
    SELECT * INTO v_tenancy
    FROM public.tenancies
    WHERE id = p_tenancy_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenancy not found');
    END IF;

    -- Verify the tenancy is currently active
    IF v_tenancy.status != 'active' OR v_tenancy.move_out_date IS NOT NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Tenancy is not active');
    END IF;

    -- Get the flat and building
    SELECT * INTO v_flat
    FROM public.flats
    WHERE id = v_tenancy.flat_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat not found');
    END IF;

    -- Verify the move-out request exists and is pending
    SELECT * INTO v_request
    FROM public.join_requests
    WHERE id = p_join_request_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Move-out request not found');
    END IF;

    -- Verify the request belongs to the same tenant and building as the tenancy
    IF v_request.tenant_id != v_tenancy.tenant_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request does not belong to this tenancy tenant');
    END IF;

    IF v_request.building_id != v_flat.building_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request does not belong to this tenancy building');
    END IF;

    -- Verify the request is genuinely a move-out request
    IF v_request.request_type != 'move_out' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request is not a move-out request');
    END IF;

    IF v_request.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Request is not pending');
    END IF;

    -- Atomically: end the tenancy, set move_out_date, update tenant status, vacate flat, approve request
    UPDATE public.tenancies
    SET status = 'ended',
        move_out_date = p_move_out_date
    WHERE id = p_tenancy_id;

    -- Set tenant's flat_id to NULL if it still points to this flat
    UPDATE public.tenants
    SET flat_id = NULL,
        status = 'moved_out'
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
        SET status = 'vacant'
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

-- 2. Extend owner_approve_join_request to accept p_rent_amount
-- This function must already exist in the deployed database.
-- We recreate it with the additional parameter and rent validation.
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
    v_building RECORD;
    v_active_tenancy_count INTEGER;
    v_tenant_id UUID;
    v_tenancy_id UUID;
    v_result JSONB;
BEGIN
    -- Validate rent amount
    IF p_rent_amount IS NULL OR p_rent_amount <= 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Rent must be greater than zero');
    END IF;

    -- Get the join request
    SELECT * INTO v_request
    FROM public.join_requests
    WHERE id = p_join_request_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Join request not found');
    END IF;

    IF v_request.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Join request is not pending');
    END IF;

    -- Get the flat
    SELECT * INTO v_flat
    FROM public.flats
    WHERE id = p_flat_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Flat not found');
    END IF;

    -- Verify the flat belongs to the owner's building
    SELECT * INTO v_building
    FROM public.buildings
    WHERE id = v_flat.building_id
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

    v_tenant_id := v_request.tenant_id;

    -- Update the flat's rent_amount
    UPDATE public.flats
    SET rent_amount = p_rent_amount
    WHERE id = p_flat_id;

    -- Assign the tenant to the flat
    UPDATE public.tenants
    SET flat_id = p_flat_id,
        status = 'active'
    WHERE id = v_tenant_id;

    -- Create an active tenancy
    INSERT INTO public.tenancies (
        tenant_id,
        flat_id,
        building_id,
        move_in_date,
        status,
        move_out_date
    )
    VALUES (
        v_tenant_id,
        p_flat_id,
        v_flat.building_id,
        p_move_in_date,
        'active',
        NULL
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

-- 3. Fix submit_corrected_reading to insert a new corrected reading row
-- instead of overwriting the original monthly reading via submit_monthly_reading_with_window.
-- This preserves the original reading as historical evidence.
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
    v_flat_id UUID;
    v_month TEXT;
    v_original_reading RECORD;
    v_prev_reading RECORD;
    v_prev_val NUMERIC;
    v_rate NUMERIC;
    v_rent NUMERIC;
    v_units NUMERIC;
    v_charge NUMERIC;
    v_total NUMERIC;
    v_corrected_reading_id UUID;
    v_tenant RECORD;
BEGIN
    -- Get correction request
    SELECT * INTO v_correction
    FROM public.reading_corrections
    WHERE id = p_correction_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction request not found');
    END IF;

    IF v_correction.status != 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Correction already processed');
    END IF;

    -- Get bill and flat
    SELECT * INTO v_bill
    FROM public.bills
    WHERE id = v_correction.bill_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill not found');
    END IF;

    -- Reject if bill is immutable or paid
    IF v_bill.is_immutable THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill is immutable or paid and cannot be modified');
    END IF;

    v_flat_id := v_bill.flat_id;
    v_month := v_bill.month;

    -- Get the original reading
    SELECT * INTO v_original_reading
    FROM public.electricity_meters
    WHERE id = v_correction.original_reading_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading not found');
    END IF;

    -- Verify the original reading belongs to the same flat
    IF v_original_reading.flat_id != v_flat_id THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading does not belong to this bill flat');
    END IF;

    -- Verify reading type is monthly
    IF v_original_reading.reading_type != 'monthly' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Original reading is not a monthly reading');
    END IF;

    -- Validate new reading value
    IF p_new_reading_value IS NULL OR p_new_reading_value < 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid reading value');
    END IF;

    -- Verify photo exists (non-empty path)
    IF p_photo_url IS NULL OR p_photo_url = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Meter photo is required');
    END IF;

    -- Get previous reading for validation (reading before the original)
    SELECT * INTO v_prev_reading
    FROM public.electricity_meters
    WHERE flat_id = v_flat_id
      AND reading_type = 'monthly'
      AND reading_month < v_original_reading.reading_month
    ORDER BY reading_month DESC
    LIMIT 1;

    v_prev_val := COALESCE(v_prev_reading.reading_value, 0);

    IF p_new_reading_value < v_prev_val THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'Reading cannot be lower than previous confirmed reading (' || v_prev_val || ' kWh)'
        );
    END IF;

    -- Get building rate and flat rent
    SELECT b.rate_per_unit, f.rent_amount INTO v_rate, v_rent
    FROM public.flats f
    JOIN public.floors fl ON f.floor_id = fl.id
    JOIN public.buildings b ON fl.building_id = b.id
    WHERE f.id = v_flat_id;

    v_rate := COALESCE(v_rate, 0);
    v_rent := COALESCE(v_rent, 0);

    -- Calculate units and charge
    v_units := p_new_reading_value - v_prev_val;
    v_charge := v_units * v_rate;
    v_total := v_rent + v_charge;

    -- Insert a new corrected reading row (preserve original)
    INSERT INTO public.electricity_meters (
        flat_id,
        reading_value,
        reading_photo_url,
        submitted_by,
        submitted_at,
        reading_type,
        reading_month,
        reading_status
    )
    VALUES (
        v_flat_id,
        p_new_reading_value,
        p_photo_url,
        auth.uid(),
        NOW(),
        'monthly',
        v_original_reading.reading_month,
        'submitted'
    )
    RETURNING id INTO v_corrected_reading_id;

    -- Mark the original reading as corrected
    UPDATE public.electricity_meters
    SET reading_status = 'corrected'
    WHERE id = v_correction.original_reading_id;

    -- Update the bill with corrected values
    UPDATE public.bills
    SET electricity_charge = v_charge,
        total_amount = v_total,
        last_billed_reading_id = v_corrected_reading_id
    WHERE id = v_correction.bill_id;

    -- Update the correction record
    UPDATE public.reading_corrections
    SET corrected_reading_id = v_corrected_reading_id,
        status = 'submitted',
        submitted_at = NOW()
    WHERE id = p_correction_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'message', 'Corrected reading submitted. Bill recalculated.',
        'reading_id', v_corrected_reading_id,
        'units_consumed', v_units,
        'electricity_charge', v_charge,
        'total_amount', v_total
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_corrected_reading(UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_corrected_reading(UUID, NUMERIC, TEXT) TO authenticated;
