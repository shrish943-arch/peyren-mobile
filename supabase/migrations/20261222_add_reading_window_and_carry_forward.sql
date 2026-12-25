-- Migration: Add reading window, carry-forward billing, and paid bill protection
-- This migration adds the necessary columns and tables for the electricity meter reading
-- schedule with carry-forward billing system.

-- 1. Add reading_status to electricity_meters
-- Tracks: 'submitted', 'missed', 'corrected'
ALTER TABLE public.electricity_meters
ADD COLUMN IF NOT EXISTS reading_status TEXT DEFAULT 'submitted'
CHECK (reading_status IN ('submitted', 'missed', 'corrected'));

-- 2. Add billing_months_covered to bills
-- Array of month strings (YYYY-MM) that this electricity charge covers
ALTER TABLE public.bills
ADD COLUMN IF NOT EXISTS billing_months_covered TEXT[] DEFAULT '{}';

-- 3. Add last_billed_reading_id to bills
-- References the electricity_meters.id of the last confirmed reading used for billing
ALTER TABLE public.bills
ADD COLUMN IF NOT EXISTS last_billed_reading_id UUID REFERENCES public.electricity_meters(id);

-- 4. Add is_immutable to bills
-- Once true (bill marked paid), the bill cannot be modified
ALTER TABLE public.bills
ADD COLUMN IF NOT EXISTS is_immutable BOOLEAN DEFAULT FALSE;

-- 5. Add reading_deadline_day to buildings
-- Configurable deadline day (1-31), default 5 (5th of following month)
ALTER TABLE public.buildings
ADD COLUMN IF NOT EXISTS reading_deadline_day INTEGER DEFAULT 5
CHECK (reading_deadline_day BETWEEN 1 AND 31);

-- 6. Create reading_corrections table for audit history
CREATE TABLE IF NOT EXISTS public.reading_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
    original_reading_id UUID NOT NULL REFERENCES public.electricity_meters(id) ON DELETE CASCADE,
    corrected_reading_id UUID REFERENCES public.electricity_meters(id) ON DELETE SET NULL,
    requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'approved', 'rejected')),
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Index for reading_corrections
CREATE INDEX IF NOT EXISTS idx_reading_corrections_bill_id ON public.reading_corrections(bill_id);
CREATE INDEX IF NOT EXISTS idx_reading_corrections_status ON public.reading_corrections(status);

-- 7. Add RLS policies for reading_corrections
ALTER TABLE public.reading_corrections ENABLE ROW LEVEL SECURITY;

-- Owners can view corrections for their buildings' bills
DROP POLICY IF EXISTS "Owners can view corrections for their bills" ON public.reading_corrections;
CREATE POLICY "Owners can view corrections for their bills"
ON public.reading_corrections
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        JOIN public.flats f ON b.flat_id = f.id
        JOIN public.floors fl ON f.floor_id = fl.id
        JOIN public.buildings bld ON fl.building_id = bld.id
        WHERE b.id = reading_corrections.bill_id
        AND bld.owner_id = auth.uid()
    )
);

-- Tenants can view corrections for their own bills
DROP POLICY IF EXISTS "Tenants can view corrections for their bills" ON public.reading_corrections;
CREATE POLICY "Tenants can view corrections for their bills"
ON public.reading_corrections
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        JOIN public.tenants t ON b.tenant_id = t.id
        WHERE b.id = reading_corrections.bill_id
        AND t.auth_user_id = auth.uid()
    )
);

-- Owners can request corrections
DROP POLICY IF EXISTS "Owners can request corrections" ON public.reading_corrections;
CREATE POLICY "Owners can request corrections"
ON public.reading_corrections
FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        JOIN public.flats f ON b.flat_id = f.id
        JOIN public.floors fl ON f.floor_id = fl.id
        JOIN public.buildings bld ON fl.building_id = bld.id
        WHERE b.id = reading_corrections.bill_id
        AND bld.owner_id = auth.uid()
        AND reading_corrections.requested_by = auth.uid()
    )
);

-- Tenants can submit corrected readings
DROP POLICY IF EXISTS "Tenants can submit corrected readings" ON public.reading_corrections;
CREATE POLICY "Tenants can submit corrected readings"
ON public.reading_corrections
FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.bills b
        JOIN public.tenants t ON b.tenant_id = t.id
        WHERE b.id = reading_corrections.bill_id
        AND t.auth_user_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.bills b
        JOIN public.tenants t ON b.tenant_id = t.id
        WHERE b.id = reading_corrections.bill_id
        AND t.auth_user_id = auth.uid()
    )
);

-- 8. Add indexes for new columns
CREATE INDEX IF NOT EXISTS idx_electricity_meters_reading_status ON public.electricity_meters(reading_status);
CREATE INDEX IF NOT EXISTS idx_bills_billing_months_covered ON public.bills USING GIN(billing_months_covered);
CREATE INDEX IF NOT EXISTS idx_bills_last_billed_reading_id ON public.bills(last_billed_reading_id);
CREATE INDEX IF NOT EXISTS idx_bills_is_immutable ON public.bills(is_immutable);
CREATE INDEX IF NOT EXISTS idx_buildings_reading_deadline_day ON public.buildings(reading_deadline_day);

-- 9. Function to get reading window status (server-authoritative, IST)
-- Returns: 'before_window', 'window_open', 'grace_period', 'closed'
CREATE OR REPLACE FUNCTION public.get_reading_window_status(
    p_flat_id UUID,
    p_month TEXT  -- YYYY-MM format
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_building_record RECORD;
    v_deadline_day INTEGER;
    v_window_start DATE;
    v_window_end DATE;
    v_grace_end DATE;
    v_now_ist TIMESTAMPTZ;
    v_current_month_start DATE;
    v_target_month_start DATE;
    v_reading_exists BOOLEAN;
    v_bill_exists BOOLEAN;
    v_bill_locked BOOLEAN;
BEGIN
    -- Get current time in IST
    v_now_ist := NOW() AT TIME ZONE 'Asia/Kolkata';
    
    -- Get building's deadline day
    SELECT b.reading_deadline_day INTO v_deadline_day
    FROM public.flats f
    JOIN public.floors fl ON f.floor_id = fl.id
    JOIN public.buildings b ON fl.building_id = b.id
    WHERE f.id = p_flat_id;
    
    IF v_deadline_day IS NULL THEN
        v_deadline_day := 5; -- default
    END IF;
    
    -- Parse target month (YYYY-MM)
    v_target_month_start := (p_month || '-01')::DATE;
    v_current_month_start := DATE_TRUNC('month', v_now_ist)::DATE;
    
    -- Calculate window: last 2 days of target month
    v_window_end := (v_target_month_start + INTERVAL '1 month - 1 day')::DATE;
    v_window_start := v_window_end - INTERVAL '1 day'; -- last 2 days
    
    -- Grace period ends on deadline_day of following month
    v_grace_end := (v_target_month_start + INTERVAL '1 month' + (v_deadline_day - 1) * INTERVAL '1 day')::DATE;
    
    -- Check if reading already submitted for this month
    SELECT EXISTS (
        SELECT 1 FROM public.electricity_meters
        WHERE flat_id = p_flat_id
        AND reading_type = 'monthly'
        AND reading_month = (p_month || '-01')
        AND reading_status = 'submitted'
    ) INTO v_reading_exists;
    
    -- Check if bill exists and is locked
    SELECT EXISTS (
        SELECT 1 FROM public.bills
        WHERE flat_id = p_flat_id
        AND month IN (p_month, p_month || '-01')
        AND is_locked = TRUE
    ) INTO v_bill_locked;
    
    -- If reading already submitted and bill locked, window is effectively closed for new submissions
    -- (but owner can unlock for correction)
    IF v_reading_exists AND v_bill_locked THEN
        RETURN jsonb_build_object(
            'status', 'submitted',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'Reading already submitted for this month'
        );
    END IF;
    
    -- If reading missed (status = missed)
    IF EXISTS (
        SELECT 1 FROM public.electricity_meters
        WHERE flat_id = p_flat_id
        AND reading_type = 'monthly'
        AND reading_month = (p_month || '-01')
        AND reading_status = 'missed'
    ) THEN
        RETURN jsonb_build_object(
            'status', 'missed',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'Reading missed for this month'
        );
    END IF;
    
    -- Determine current window status based on IST date
    IF v_now_ist::DATE < v_window_start THEN
        RETURN jsonb_build_object(
            'status', 'before_window',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'Reading submission not open yet'
        );
    ELSIF v_now_ist::DATE BETWEEN v_window_start AND v_window_end THEN
        RETURN jsonb_build_object(
            'status', 'window_open',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'Monthly meter reading is open'
        );
    ELSIF v_now_ist::DATE BETWEEN v_window_end + INTERVAL '1 day' AND v_grace_end THEN
        RETURN jsonb_build_object(
            'status', 'grace_period',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'You have missed the regular reading window. You can still submit your reading until the ' || v_deadline_day || 'th.'
        );
    ELSE
        RETURN jsonb_build_object(
            'status', 'closed',
            'window_start', v_window_start,
            'window_end', v_window_end,
            'grace_end', v_grace_end,
            'message', 'Reading missed. Your electricity consumption will be carried forward to the next bill.'
        );
    END IF;
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.get_reading_window_status(UUID, TEXT) TO authenticated;

-- 10. Function to get last confirmed reading before a given month
CREATE OR REPLACE FUNCTION public.get_last_confirmed_reading(
    p_flat_id UUID,
    p_before_month TEXT  -- YYYY-MM format
)
RETURNS SETOF public.electricity_meters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_before_date DATE;
BEGIN
    v_before_date := (p_before_month || '-01')::DATE;
    
    RETURN QUERY
    SELECT em.*
    FROM public.electricity_meters em
    WHERE em.flat_id = p_flat_id
    AND em.reading_status = 'submitted'
    AND (
        (em.reading_type = 'initial') OR
        (em.reading_type = 'monthly' AND (em.reading_month)::DATE < v_before_date)
    )
    ORDER BY 
        CASE WHEN em.reading_type = 'initial' THEN 0 ELSE 1 END,
        COALESCE(em.reading_month, '0000-01-01')::DATE DESC
    LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_last_confirmed_reading(UUID, TEXT) TO authenticated;

-- 11. Function to mark reading as missed (called after grace period)
CREATE OR REPLACE FUNCTION public.mark_reading_missed(
    p_flat_id UUID,
    p_month TEXT  -- YYYY-MM format
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_reading_id UUID;
    v_bill_id UUID;
BEGIN
    -- Find or create the monthly reading record for this month
    SELECT id INTO v_reading_id
    FROM public.electricity_meters
    WHERE flat_id = p_flat_id
    AND reading_type = 'monthly'
    AND reading_month = (p_month || '-01');
    
    IF v_reading_id IS NULL THEN
        -- Create a missed reading record
        INSERT INTO public.electricity_meters (
            flat_id, reading_value, reading_photo_url, submitted_by,
            submitted_at, reading_type, reading_month, reading_status
        )
        SELECT 
            p_flat_id, 0, NULL, auth.uid(),
            NOW(), 'monthly', (p_month || '-01'), 'missed'
        RETURNING id INTO v_reading_id;
    ELSE
        -- Update existing to missed
        UPDATE public.electricity_meters
        SET reading_status = 'missed',
            reading_value = 0,
            reading_photo_url = NULL
        WHERE id = v_reading_id;
    END IF;
    
    -- Create a rent-only bill for this month (no electricity charge)
    -- Check if bill already exists
    SELECT id INTO v_bill_id
    FROM public.bills
    WHERE flat_id = p_flat_id
    AND month IN (p_month, p_month || '-01');
    
    IF v_bill_id IS NULL THEN
        -- Get tenant and rent amount
        INSERT INTO public.bills (
            flat_id, tenant_id, month, rent_amount, electricity_charge,
            total_amount, status, payment_method, is_locked,
            billing_months_covered, last_billed_reading_id
        )
        SELECT 
            f.id, t.id, p_month, f.rent_amount, 0,
            f.rent_amount, 'pending', 'manual', TRUE,
            ARRAY[]::TEXT[], NULL
        FROM public.flats f
        JOIN public.tenants t ON t.flat_id = f.id AND t.status = 'active'
        WHERE f.id = p_flat_id
        RETURNING id INTO v_bill_id;
    END IF;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'reading_id', v_reading_id,
        'bill_id', v_bill_id,
        'message', 'Reading marked as missed. Rent-only bill created.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_reading_missed(UUID, TEXT) TO authenticated;

-- 12. Function to calculate carry-forward electricity charge
CREATE OR REPLACE FUNCTION public.calculate_carry_forward_charge(
    p_flat_id UUID,
    p_current_reading_value NUMERIC,
    p_current_month TEXT  -- YYYY-MM format
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_last_reading RECORD;
    v_rate_per_unit NUMERIC;
    v_units NUMERIC;
    v_charge NUMERIC;
    v_months_covered TEXT[];
    v_month_start DATE;
    v_last_month_start DATE;
BEGIN
    -- Get last confirmed reading
    SELECT * INTO v_last_reading
    FROM public.get_last_confirmed_reading(p_flat_id, p_current_month)
    LIMIT 1;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'No previous confirmed reading found'
        );
    END IF;
    
    -- Get building rate
    SELECT b.rate_per_unit INTO v_rate_per_unit
    FROM public.flats f
    JOIN public.floors fl ON f.floor_id = fl.id
    JOIN public.buildings b ON fl.building_id = b.id
    WHERE f.id = p_flat_id;
    
    IF v_rate_per_unit IS NULL THEN
        v_rate_per_unit := 0;
    END IF;
    
    -- Calculate units and charge
    v_units := p_current_reading_value - v_last_reading.reading_value;
    IF v_units < 0 THEN
        v_units := 0;
    END IF;
    v_charge := v_units * v_rate_per_unit;
    
    -- Determine months covered (from month after last reading to current month)
    v_month_start := (p_current_month || '-01')::DATE;
    v_last_month_start := COALESCE(v_last_reading.reading_month, v_last_reading.submitted_at::DATE)::DATE;
    
    -- Generate array of months covered
    WITH RECURSIVE months AS (
        SELECT (v_last_month_start + INTERVAL '1 month')::DATE AS month_start
        UNION ALL
        SELECT (month_start + INTERVAL '1 month')::DATE
        FROM months
        WHERE month_start < v_month_start
    )
    SELECT ARRAY_AGG(TO_CHAR(month_start, 'YYYY-MM')) INTO v_months_covered
    FROM months;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'last_reading_value', v_last_reading.reading_value,
        'last_reading_month', TO_CHAR(v_last_month_start, 'YYYY-MM'),
        'current_reading_value', p_current_reading_value,
        'units_consumed', v_units,
        'rate_per_unit', v_rate_per_unit,
        'electricity_charge', v_charge,
        'months_covered', v_months_covered,
        'last_billed_reading_id', v_last_reading.id
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_carry_forward_charge(UUID, NUMERIC, TEXT) TO authenticated;

-- 12b. Function to get previous reading for a flat (mirrors web baseline)
-- Returns the previous calendar month's monthly reading, else the initial reading
CREATE OR REPLACE FUNCTION public.previous_reading_for_flat(
    p_flat_id UUID,
    p_current_month_key TEXT  -- YYYY-MM-01 format
)
RETURNS SETOF public.electricity_meters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_prev_month_key TEXT;
BEGIN
    -- Calculate previous month key from current month key
    v_prev_month_key := TO_CHAR((p_current_month_key::DATE - INTERVAL '1 month'), 'YYYY-MM-01');
    
    -- First try to find previous calendar month's monthly reading
    RETURN QUERY
    SELECT em.*
    FROM public.electricity_meters em
    WHERE em.flat_id = p_flat_id
    AND em.reading_type = 'monthly'
    AND em.reading_month = v_prev_month_key
    AND em.reading_status = 'submitted'
    LIMIT 1;
    
    -- If not found, fall back to initial reading
    IF NOT FOUND THEN
        RETURN QUERY
        SELECT em.*
        FROM public.electricity_meters em
        WHERE em.flat_id = p_flat_id
        AND em.reading_type = 'initial'
        LIMIT 1;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.previous_reading_for_flat(UUID, TEXT) TO authenticated;

-- 13. Function to submit monthly reading with window enforcement
CREATE OR REPLACE FUNCTION public.submit_monthly_reading_with_window(
    p_flat_id UUID,
    p_submitted_by UUID,
    p_reading_value NUMERIC,
    p_month TEXT,  -- YYYY-MM format
    p_photo_url TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_window JSONB;
    v_prev_reading RECORD;
    v_prev_val NUMERIC;
    v_rate NUMERIC;
    v_rent NUMERIC;
    v_units NUMERIC;
    v_charge NUMERIC;
    v_total NUMERIC;
    v_bill_month TEXT;
    v_this_month_id UUID;
    v_inserted_reading_id UUID;
    v_meter RECORD;
    v_tenant RECORD;
    v_existing_bill RECORD;
    v_carry_forward JSONB;
    v_months_covered TEXT[];
    v_last_billed_reading_id UUID;
BEGIN
    -- Check reading window status
    v_window := public.get_reading_window_status(p_flat_id, p_month);
    
    -- Allow submission during window_open or grace_period
    -- Also allow if reading already exists and bill is unlocked (re-upload)
    IF (v_window->>'status') NOT IN ('window_open', 'grace_period') THEN
        -- Check if this is a re-upload for an unlocked bill
        SELECT * INTO v_existing_bill
        FROM public.bills
        WHERE flat_id = p_flat_id
        AND month IN (p_month, p_month || '-01')
        AND is_locked = FALSE
        LIMIT 1;
        
        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'error', v_window->>'message',
                'window_status', v_window->>'status'
            );
        END IF;
    END IF;
    
    -- Validate reading value
    IF p_reading_value < 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid reading value');
    END IF;
    
    IF p_photo_url IS NULL OR p_photo_url = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Meter photo is required');
    END IF;
    
    -- Get previous reading for validation
    SELECT * INTO v_prev_reading
    FROM public.previous_reading_for_flat(p_flat_id, p_month || '-01');
    
    v_prev_val := COALESCE(v_prev_reading.reading_value, 0);
    
    IF p_reading_value < v_prev_val THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'Reading cannot be lower than previous reading (' || v_prev_val || ' kWh)'
        );
    END IF;
    
    -- Get building rate and flat rent
    SELECT b.rate_per_unit, f.rent_amount INTO v_rate, v_rent
    FROM public.flats f
    JOIN public.floors fl ON f.floor_id = fl.id
    JOIN public.buildings b ON fl.building_id = b.id
    WHERE f.id = p_flat_id;
    
    v_rate := COALESCE(v_rate, 0);
    v_rent := COALESCE(v_rent, 0);
    
    -- Check if this is a grace period submission (previous month)
    -- If so, calculate carry-forward charge
    IF (v_window->>'status') = 'grace_period' THEN
        v_carry_forward := public.calculate_carry_forward_charge(p_flat_id, p_reading_value, p_month);
        IF NOT (v_carry_forward->>'success')::BOOLEAN THEN
            RETURN v_carry_forward;
        END IF;
        
        v_units := (v_carry_forward->>'units_consumed')::NUMERIC;
        v_charge := (v_carry_forward->>'electricity_charge')::NUMERIC;
        v_months_covered := (v_carry_forward->>'months_covered')::TEXT[];
        v_last_billed_reading_id := (v_carry_forward->>'last_billed_reading_id')::UUID;
    ELSE
        -- Normal submission: units = current - previous
        v_units := p_reading_value - v_prev_val;
        v_charge := v_units * v_rate;
        v_months_covered := ARRAY[p_month];
        v_last_billed_reading_id := NULL; -- Will be set to this reading's ID after insert
    END IF;
    
    v_total := v_rent + v_charge;
    v_bill_month := p_month; -- web format YYYY-MM
    
    -- Upsert monthly reading
    SELECT id INTO v_this_month_id
    FROM public.electricity_meters
    WHERE flat_id = p_flat_id
    AND reading_type = 'monthly'
    AND reading_month = (p_month || '-01');
    
    IF v_this_month_id IS NOT NULL THEN
        -- Update existing
        UPDATE public.electricity_meters
        SET reading_value = p_reading_value,
            reading_photo_url = p_photo_url,
            submitted_by = p_submitted_by,
            submitted_at = NOW(),
            reading_status = 'submitted'
        WHERE id = v_this_month_id
        RETURNING * INTO v_meter;
        v_inserted_reading_id := v_this_month_id;
    ELSE
        -- Insert new
        INSERT INTO public.electricity_meters (
            flat_id, reading_value, reading_photo_url, submitted_by,
            submitted_at, reading_type, reading_month, reading_status
        )
        VALUES (
            p_flat_id, p_reading_value, p_photo_url, p_submitted_by,
            NOW(), 'monthly', (p_month || '-01'), 'submitted'
        )
        RETURNING * INTO v_meter;
        v_inserted_reading_id := v_meter.id;
    END IF;
    
    -- For normal submission, last_billed_reading_id is this reading
    IF (v_window->>'status') != 'grace_period' THEN
        v_last_billed_reading_id := v_inserted_reading_id;
    END IF;
    
    -- Get active tenant
    SELECT * INTO v_tenant
    FROM public.tenants
    WHERE flat_id = p_flat_id
    AND status = 'active'
    LIMIT 1;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'No active tenant for this flat');
    END IF;
    
    -- Check if bill exists
    SELECT * INTO v_existing_bill
    FROM public.bills
    WHERE flat_id = p_flat_id
    AND month IN (v_bill_month, v_bill_month || '-01')
    LIMIT 1;
    
    IF v_existing_bill.id IS NULL THEN
        -- Create new bill
        INSERT INTO public.bills (
            flat_id, tenant_id, month, rent_amount, electricity_charge,
            total_amount, status, payment_method, is_locked,
            billing_months_covered, last_billed_reading_id
        )
        VALUES (
            p_flat_id, v_tenant.id, v_bill_month, v_rent, v_charge,
            v_total, 'pending', 'manual', TRUE,
            v_months_covered, v_last_billed_reading_id
        );
    ELSIF NOT v_existing_bill.is_locked THEN
        -- Update unlocked bill (re-upload)
        UPDATE public.bills
        SET electricity_charge = v_charge,
            total_amount = v_total,
            is_locked = TRUE,
            billing_months_covered = v_months_covered,
            last_billed_reading_id = v_last_billed_reading_id
        WHERE id = v_existing_bill.id;
    END IF;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'reading', v_meter,
        'units_consumed', v_units,
        'electricity_charge', v_charge,
        'total_amount', v_total,
        'months_covered', v_months_covered,
        'window_status', v_window->>'status'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_monthly_reading_with_window(UUID, UUID, NUMERIC, TEXT, TEXT) TO authenticated;

-- 14. Function to request reading correction (owner)
CREATE OR REPLACE FUNCTION public.request_reading_correction(
    p_bill_id UUID,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_bill RECORD;
    v_reading_id UUID;
BEGIN
    -- Verify bill exists and is not paid/immutable
    SELECT * INTO v_bill
    FROM public.bills
    WHERE id = p_bill_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill not found');
    END IF;
    
    IF v_bill.is_immutable OR v_bill.status = 'paid' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot request correction for paid/immutable bill');
    END IF;
    
    -- Find the reading associated with this bill
    SELECT em.id INTO v_reading_id
    FROM public.electricity_meters em
    WHERE em.flat_id = v_bill.flat_id
    AND em.reading_type = 'monthly'
    AND em.reading_month = (v_bill.month || '-01')
    AND em.reading_status = 'submitted'
    LIMIT 1;
    
    IF v_reading_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'No submitted reading found for this bill');
    END IF;
    
    -- Create correction request
    INSERT INTO public.reading_corrections (
        bill_id, original_reading_id, requested_by, reason
    )
    VALUES (
        p_bill_id, v_reading_id, auth.uid(), p_reason
    )
    RETURNING id INTO v_reading_id; -- reuse variable
    
    -- Unlock the bill for correction
    UPDATE public.bills
    SET is_locked = FALSE
    WHERE id = p_bill_id;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'correction_id', v_reading_id,
        'message', 'Correction requested. Bill unlocked for tenant to re-submit.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_reading_correction(UUID, TEXT) TO authenticated;

-- 15. Function to submit corrected reading (tenant)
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
    v_result JSONB;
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
    
    v_flat_id := v_bill.flat_id;
    v_month := v_bill.month;
    
    -- Submit corrected reading (bypass window check since owner requested)
    v_result := public.submit_monthly_reading_with_window(
        v_flat_id, auth.uid(), p_new_reading_value, v_month, p_photo_url
    );
    
    IF NOT (v_result->>'success')::BOOLEAN THEN
        RETURN v_result;
    END IF;
    
    -- Update correction record
    UPDATE public.reading_corrections
    SET corrected_reading_id = (v_result->'reading'->>'id')::UUID,
        status = 'submitted',
        submitted_at = NOW()
    WHERE id = p_correction_id;
    
    -- Mark original reading as corrected
    UPDATE public.electricity_meters
    SET reading_status = 'corrected'
    WHERE id = v_correction.original_reading_id;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'message', 'Corrected reading submitted. Bill relocked.',
        'reading', v_result->'reading'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_corrected_reading(UUID, NUMERIC, TEXT) TO authenticated;

-- 16. Function to finalize bill (owner review before payment)
CREATE OR REPLACE FUNCTION public.finalize_bill(
    p_bill_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_bill RECORD;
BEGIN
    SELECT * INTO v_bill
    FROM public.bills
    WHERE id = p_bill_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill not found');
    END IF;
    
    IF v_bill.is_immutable THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill already finalized/immutable');
    END IF;
    
    -- Lock the bill (prevent further reading changes)
    UPDATE public.bills
    SET is_locked = TRUE
    WHERE id = p_bill_id;
    
    RETURN jsonb_build_object(
        'success', TRUE,
        'message', 'Bill finalized and locked. Ready for payment.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_bill(UUID) TO authenticated;

-- 17. Trigger to enforce paid bill immutability
CREATE OR REPLACE FUNCTION public.enforce_bill_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF OLD.is_immutable THEN
        RAISE EXCEPTION 'Cannot modify immutable (paid) bill';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_bill_immutability ON public.bills;
CREATE TRIGGER trigger_bill_immutability
BEFORE UPDATE ON public.bills
FOR EACH ROW
EXECUTE FUNCTION public.enforce_bill_immutability();

-- 18. Update markBillPaid to set is_immutable = TRUE
-- This will be handled in application code, but we add a helper function
CREATE OR REPLACE FUNCTION public.mark_bill_paid_immutable(
    p_bill_id UUID,
    p_method TEXT DEFAULT 'manual',
    p_razorpay_payment_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_bill RECORD;
BEGIN
    SELECT * INTO v_bill
    FROM public.bills
    WHERE id = p_bill_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill not found');
    END IF;
    
    IF v_bill.is_immutable THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Bill already paid/immutable');
    END IF;
    
    UPDATE public.bills
    SET status = 'paid',
        payment_method = p_method,
        razorpay_payment_id = p_razorpay_payment_id,
        is_immutable = TRUE,
        is_locked = TRUE
    WHERE id = p_bill_id;
    
    RETURN jsonb_build_object('success', TRUE, 'message', 'Bill marked as paid and immutable');
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_bill_paid_immutable(UUID, TEXT, TEXT) TO authenticated;