-- Migration: Fix DATE/TEXT mismatches in electricity reading flow
-- This migration corrects all functions that compare electricity_meters.reading_month (TEXT, format 'YYYY-MM-01')
-- with TEXT parameters, ensuring proper DATE conversions where needed.

-- 1. Fix get_reading_window_status - reading_month is TEXT, p_month is TEXT (YYYY-MM)
-- The comparison reading_month = (p_month || '-01') is correct (both TEXT)
-- But v_target_month_start uses ::DATE cast which is correct
-- No changes needed for this function - it already handles types correctly

-- 2. Fix get_last_confirmed_reading - reading_month is TEXT, needs proper DATE cast
-- The issue: (em.reading_month)::DATE < v_before_date where reading_month is TEXT 'YYYY-MM-01'
-- This should work since 'YYYY-MM-01'::DATE is valid, but let's make it explicit
-- Also COALESCE(em.reading_month, '0000-01-01')::DATE - '0000-01-01' is not a valid DATE in PostgreSQL
-- Fix: Use a valid minimum date or handle NULL differently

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
        COALESCE(NULLIF(em.reading_month, ''), '1970-01-01')::DATE DESC
    LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_last_confirmed_reading(UUID, TEXT) TO authenticated;

-- 3. Fix previous_reading_for_flat - reading_month is TEXT, p_current_month_key is TEXT 'YYYY-MM-01'
-- The comparison em.reading_month = v_prev_month_key is correct (both TEXT)
-- But v_prev_month_key calculation uses ::DATE cast on TEXT which is correct
-- No changes needed - this function already handles types correctly

-- 4. Fix mark_reading_missed - reading_month is TEXT, p_month is TEXT (YYYY-MM)
-- The comparison reading_month = (p_month || '-01') is correct (both TEXT)
-- The INSERT uses (p_month || '-01') which is correct
-- No changes needed - this function already handles types correctly

-- 5. Fix submit_monthly_reading_with_window - reading_month is TEXT, p_month is TEXT (YYYY-MM)
-- The comparisons reading_month = (p_month || '-01') are correct (both TEXT)
-- The INSERT uses (p_month || '-01') which is correct
-- The bill month comparison month IN (p_month, p_month || '-01') handles both formats
-- No changes needed - this function already handles types correctly

-- 6. Fix request_reading_correction - reading_month is TEXT, v_bill.month is TEXT (YYYY-MM)
-- The comparison em.reading_month = (v_bill.month || '-01') is correct (both TEXT)
-- No changes needed - this function already handles types correctly

-- 7. Fix calculate_carry_forward_charge - reading_month is TEXT, needs proper DATE handling
-- The issue: COALESCE(v_last_reading.reading_month, v_last_reading.submitted_at::DATE)::DATE
-- v_last_reading.reading_month is TEXT 'YYYY-MM-01', submitted_at is TIMESTAMPTZ
-- This should work but let's make it more robust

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
    
    -- Handle reading_month (TEXT 'YYYY-MM-01') or fall back to submitted_at
    IF v_last_reading.reading_month IS NOT NULL AND v_last_reading.reading_month != '' THEN
        v_last_month_start := (v_last_reading.reading_month)::DATE;
    ELSE
        v_last_month_start := (v_last_reading.submitted_at AT TIME ZONE 'Asia/Kolkata')::DATE;
    END IF;
    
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

-- Summary of fixes:
-- 1. get_last_confirmed_reading: Fixed COALESCE to use valid date '1970-01-01' instead of invalid '0000-01-01'
-- 2. calculate_carry_forward_charge: Made reading_month handling more explicit with NULL/empty check
-- All other functions already correctly compare TEXT reading_month with TEXT parameters
-- The reading_month column stores 'YYYY-MM-01' format strings, and all comparisons use the same format