import type {
  Announcement,
  Bill,
  Building,
  Conversation,
  ConversationMessage,
  ConversationWithLastMessage,
  DbMessage,
  Dispute,
  DisputeMessage,
  DisputeMessageUI,
  DisputeWithLastMessage,
  ElectricityMeter,
  Flat,
  Floor,
  HelpMessage,
  HelpMessageUI,
  HelpSession,
  HelpSessionWithLastMessage,
  JoinRequest,
  Message,
  OwnerApproveJoinRequestResult,
  OwnerMoveOutTenancyResult,
  Plan,
  SubmitInitialReadingResult,
  SubmitMonthlyReadingResult,
  SubscriptionWithPlan,
  Tenancy,
  Tenant,
} from "@/data/types";
import type { ReadingWindowStatus } from "@/data/types";
import { isMoveOutRequest } from "@/data/types";
import { supabase } from "@/lib/supabase";

function code() {
  return `BLD${Math.floor(1000 + Math.random() * 9000)}`;
}

// ── Buildings ──────────────────────────────────────────────

export async function listOwnerBuildings(ownerId: string) {
  const { data, error } = await supabase
    .from("buildings")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Building[];
}

export async function searchBuildings(query: string) {
  const q = query.trim();
  if (!q) return [] as Building[];
  // Match web tenant search: server-side OR across name/address/city/code fields.
  const pattern = `%${q.replace(/[%_,]/g, "")}%`;
  const { data, error } = await supabase
    .from("buildings")
    .select("*")
    .or(
      [
        `name.ilike.${pattern}`,
        `address_line1.ilike.${pattern}`,
        `city.ilike.${pattern}`,
        `state.ilike.${pattern}`,
        `postal_code.ilike.${pattern}`,
        `building_code.ilike.${pattern}`,
      ].join(","),
    )
    .limit(50);
  if (error) {
    // Fallback if PostgREST rejects the filter (special chars / RLS).
    const { data: all, error: allErr } = await supabase.from("buildings").select("*").limit(100);
    if (allErr) throw allErr;
    const lower = q.toLowerCase();
    return ((all ?? []) as Building[]).filter((b) =>
      [b.name, b.address_line1, b.city, b.state, b.postal_code, b.building_code, b.address ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(lower),
    );
  }
  return (data ?? []) as Building[];
}

export async function getBuilding(id: string) {
  const { data, error } = await supabase.from("buildings").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Building | null;
}

export async function createBuilding(input: {
  owner_id: string;
  name: string;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  rate_per_unit: number;
  building_code?: string;
}) {
  const { data, error } = await supabase
    .from("buildings")
    .insert({
      ...input,
      building_code: input.building_code ?? code(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Building;
}

export async function floorsOfBuilding(buildingId: string) {
  const { data, error } = await supabase
    .from("floors")
    .select("*")
    .eq("building_id", buildingId)
    .order("floor_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Floor[];
}

export async function createFloor(buildingId: string, floorNumber: number) {
  const { data, error } = await supabase
    .from("floors")
    .insert({ building_id: buildingId, floor_number: floorNumber })
    .select("*")
    .single();
  if (error) throw error;
  return data as Floor;
}

export async function flatsOfBuilding(buildingId: string) {
  const floors = await floorsOfBuilding(buildingId);
  const ids = floors.map((f) => f.id);
  if (ids.length === 0) return [] as Flat[];
  const { data, error } = await supabase.from("flats").select("*").in("floor_id", ids);
  if (error) throw error;
  return (data ?? []) as Flat[];
}

export async function vacantFlatsOfBuilding(buildingId: string) {
  const flats = await flatsOfBuilding(buildingId);
  return flats.filter((f) => f.status === "vacant");
}

export async function createFlat(floorId: string, flatNumber: string, rentAmount: number) {
  const { data, error } = await supabase
    .from("flats")
    .insert({ floor_id: floorId, flat_number: flatNumber, rent_amount: rentAmount, status: "vacant" })
    .select("*")
    .single();
  if (error) throw error;
  return data as Flat;
}

export async function getFlat(id: string) {
  const { data, error } = await supabase.from("flats").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Flat | null;
}

export async function buildingOfFlat(flatId: string | null | undefined) {
  if (!flatId) return null;
  const flat = await getFlat(flatId);
  if (!flat) return null;
  const { data: floor } = await supabase.from("floors").select("*").eq("id", flat.floor_id).maybeSingle();
  if (!floor) return null;
  return getBuilding((floor as Floor).building_id);
}

// ── Tenants / join ─────────────────────────────────────────

export async function getActiveTenantForAuth(authUserId: string) {
  const { data, error } = await supabase
    .from("tenants")
    .select("*")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .not("flat_id", "is", null)
    .maybeSingle();
  if (error) throw error;
  return data as Tenant | null;
}

export async function listTenantsForOwner(ownerId: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const allFlats: Flat[] = [];
  for (const b of buildings) {
    allFlats.push(...(await flatsOfBuilding(b.id)));
  }
  const flatIds = allFlats.map((f) => f.id);
  if (flatIds.length === 0) return [] as Tenant[];
  const { data, error } = await supabase.from("tenants").select("*").in("flat_id", flatIds);
  if (error) throw error;
  return (data ?? []) as Tenant[];
}

export async function getTenant(id: string) {
  const { data, error } = await supabase.from("tenants").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Tenant | null;
}

export async function pendingJoinForAuth(authUserId: string) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("*")
    .eq("tenant_auth_id", authUserId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = ((data ?? []) as JoinRequest[]).filter((r) => !isMoveOutRequest(r));
  return rows[0] ?? null;
}

export async function latestJoinForAuth(authUserId: string) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("*")
    .eq("tenant_auth_id", authUserId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = ((data ?? []) as JoinRequest[]).filter((r) => !isMoveOutRequest(r));
  return rows[0] ?? null;
}

export async function submitJoinRequest(input: {
  tenant_auth_id: string;
  building_id: string;
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  govt_id_url: string;
}) {
  const { data: existing } = await supabase
    .from("join_requests")
    .select("id")
    .eq("tenant_auth_id", input.tenant_auth_id)
    .eq("building_id", input.building_id)
    .eq("status", "pending")
    .maybeSingle();
  if (existing) {
    throw new Error("You already have a pending request for this building.");
  }

  const { data, error } = await supabase
    .from("join_requests")
    .insert({ ...input, status: "pending" })
    .select("*")
    .single();
  if (error) throw error;
  return data as JoinRequest;
}

export async function pendingMoveOutForAuth(authUserId: string) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("*")
    .eq("tenant_auth_id", authUserId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = ((data ?? []) as JoinRequest[]).filter((r) => isMoveOutRequest(r));
  return rows[0] ?? null;
}

export async function listPendingJoinRequests(ownerId: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const ids = buildings.map((b) => b.id);
  if (ids.length === 0) return [] as JoinRequest[];
  const { data, error } = await supabase
    .from("join_requests")
    .select("*")
    .in("building_id", ids)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as JoinRequest[]).filter((r) => !isMoveOutRequest(r));
}

export async function listMoveOutRequests(ownerId: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const ids = buildings.map((b) => b.id);
  if (ids.length === 0) return [] as JoinRequest[];
  const { data, error } = await supabase
    .from("join_requests")
    .select("*")
    .in("building_id", ids)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as JoinRequest[]).filter((r) => isMoveOutRequest(r));
}

export async function approveJoinRequest(requestId: string, flatId: string, rentAmount?: number) {
  const { data: req, error: reqErr } = await supabase
    .from("join_requests")
    .select("*")
    .eq("id", requestId)
    .single();
  if (reqErr) throw reqErr;
  const request = req as JoinRequest;

  const { data: existing } = await supabase
    .from("tenants")
    .select("*")
    .eq("auth_user_id", request.tenant_auth_id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("tenants")
      .update({
        flat_id: flatId,
        status: "active",
        full_name: request.full_name,
        email: request.email,
        phone: request.phone,
        profession: request.profession,
      })
      .eq("id", (existing as Tenant).id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("tenants").insert({
      auth_user_id: request.tenant_auth_id,
      flat_id: flatId,
      full_name: request.full_name,
      email: request.email,
      phone: request.phone,
      profession: request.profession,
      status: "active",
    });
    if (error) throw error;
  }

  const flatPatch: { status: string; rent_amount?: number } = { status: "occupied" };
  if (typeof rentAmount === "number" && Number.isFinite(rentAmount) && rentAmount >= 0) {
    flatPatch.rent_amount = rentAmount;
  }
  const { error: flatErr } = await supabase.from("flats").update(flatPatch).eq("id", flatId);
  if (flatErr) throw flatErr;

  const { error: jrErr } = await supabase
    .from("join_requests")
    .update({ status: "approved" })
    .eq("id", requestId);
  if (jrErr) throw jrErr;
}

export async function rejectJoinRequest(requestId: string) {
  const { error } = await supabase.from("join_requests").update({ status: "rejected" }).eq("id", requestId);
  if (error) throw error;
}

export async function requestMoveOut(input: {
  tenantAuthId: string;
  buildingId: string;
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  reason: string;
}) {
  const { data, error } = await supabase
    .from("join_requests")
    .insert({
      tenant_auth_id: input.tenantAuthId,
      building_id: input.buildingId,
      full_name: input.full_name,
      email: input.email,
      phone: input.phone,
      profession: input.profession,
      govt_id_url: `move-out:${input.reason}`,
      status: "pending",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as JoinRequest;
}

export async function approveMoveOut(requestId: string, tenantId: string, flatId: string) {
  const { error: tErr } = await supabase
    .from("tenants")
    .update({ flat_id: null, status: "moved_out" })
    .eq("id", tenantId);
  if (tErr) throw tErr;
  const { error: fErr } = await supabase.from("flats").update({ status: "vacant" }).eq("id", flatId);
  if (fErr) throw fErr;
  const { error: jErr } = await supabase
    .from("join_requests")
    .update({ status: "approved" })
    .eq("id", requestId);
  if (jErr) throw jErr;
}

export async function rejectMoveOut(requestId: string) {
  return rejectJoinRequest(requestId);
}

// ── Tenancy RPC wrappers ───────────────────────────────────

export async function ownerApproveJoinRequest(input: {
  joinRequestId: string;
  flatId: string;
  moveInDate: string;
  rentAmount: number;
}) {
  const { data, error } = await supabase.rpc("owner_approve_join_request", {
    p_join_request_id: input.joinRequestId,
    p_flat_id: input.flatId,
    p_move_in_date: input.moveInDate,
    p_rent_amount: input.rentAmount,
  });
  if (error) throw error;
  return data as OwnerApproveJoinRequestResult;
}

export async function ownerMoveOutTenancy(input: {
  tenancyId: string;
  moveOutDate: string;
  joinRequestId: string;
}) {
  const { data, error } = await supabase.rpc("owner_move_out_tenancy", {
    p_tenancy_id: input.tenancyId,
    p_move_out_date: input.moveOutDate,
    p_join_request_id: input.joinRequestId,
  });
  if (error) throw error;
  return data as OwnerMoveOutTenancyResult;
}

export async function submitInitialReadingForTenancy(input: {
  tenancyId: string;
  readingValue: number;
  photoPath: string;
}) {
  const val = Number(input.readingValue);
  if (!Number.isFinite(val) || val < 0) throw new Error("Please enter a valid meter reading");
  const { data, error } = await supabase.rpc("submit_initial_reading_for_tenancy", {
    p_tenancy_id: input.tenancyId,
    p_reading_value: val,
    p_photo_path: input.photoPath,
  });
  if (error) throw error;
  return data as SubmitInitialReadingResult;
}

export async function submitMonthlyReadingForTenancy(input: {
  tenancyId: string;
  readingValue: number;
  month: string;
  photoPath: string;
}) {
  const val = Number(input.readingValue);
  if (!Number.isFinite(val)) throw new Error("Please enter a valid meter reading");
  const { data, error } = await supabase.rpc("submit_monthly_reading_for_tenancy", {
    p_tenancy_id: input.tenancyId,
    p_reading_value: val,
    p_month: input.month,
    p_photo_path: input.photoPath,
  });
  if (error) throw error;
  return data as SubmitMonthlyReadingResult;
}

// ── Tenancy-aware reads ────────────────────────────────────

export async function getActiveTenancyForTenant(tenantId: string) {
  const { data, error } = await supabase
    .from("tenancies")
    .select("id, tenant_id, flat_id, building_id, move_in_date, move_out_date, status, created_at")
    .eq("tenant_id", tenantId)
    .eq("status", "active")
    .is("move_out_date", null)
    .maybeSingle();
  if (error) throw error;
  return data as Tenancy | null;
}

/** Fetch all active tenancies belonging to an owner's buildings. */
export async function getActiveTenanciesForOwner(ownerId: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const buildingIds = buildings.map((b) => b.id);
  if (buildingIds.length === 0) return [] as Tenancy[];

  const { data, error } = await supabase
    .from("tenancies")
    .select("id, tenant_id, flat_id, building_id, move_in_date, move_out_date, status, created_at")
    .in("building_id", buildingIds)
    .eq("status", "active")
    .is("move_out_date", null)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as Tenancy[];
}

export async function getInitialReadingForTenancy(tenancyId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .eq("reading_type", "initial")
    .eq("reading_status", "submitted")
    .order("submitted_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as ElectricityMeter | null) ?? null;
}

export async function hasInitialReadingForTenancy(tenancyId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("id")
    .eq("tenancy_id", tenancyId)
    .eq("reading_type", "initial")
    .eq("reading_status", "submitted")
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function hasAnyReadingForTenancy(tenancyId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("id")
    .eq("tenancy_id", tenancyId)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function getTenancyReadings(tenancyId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as ElectricityMeter[];
}

export async function getTenancyBills(tenancyId: string) {
  const { data, error } = await supabase
    .from("bills")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .order("month", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Bill[];
}

export interface TenancyWithDetails extends Tenancy {
  tenant: Tenant | null;
  flat: Flat | null;
  floor: Floor | null;
}

/** Fetch ended (moved out) tenancies for a building, with tenant, flat, and floor details. */
export async function getTenanciesForBuilding(buildingId: string) {
  const { data: tenancies, error } = await supabase
    .from("tenancies")
    .select("id, tenant_id, flat_id, building_id, move_in_date, move_out_date, status, created_at")
    .eq("building_id", buildingId)
    .or("status.eq.ended,move_out_date.not.is.null")
    .order("move_out_date", { ascending: false });
  if (error) throw error;
  const rows = (tenancies ?? []) as Tenancy[];
  if (rows.length === 0) return [] as TenancyWithDetails[];

  const tenantIds = [...new Set(rows.map((r) => r.tenant_id))];
  const flatIds = [...new Set(rows.map((r) => r.flat_id))];

  const [tenants, flats, floors] = await Promise.all([
    tenantIds.length ? supabase.from("tenants").select("*").in("id", tenantIds) : { data: [] },
    flatIds.length ? supabase.from("flats").select("*").in("id", flatIds) : { data: [] },
    supabase.from("floors").select("*"),
  ]);

  const tenantMap = new Map<string, Tenant>();
  (tenants.data ?? []).forEach((t) => tenantMap.set(t.id, t as Tenant));
  const flatMap = new Map<string, Flat>();
  (flats.data ?? []).forEach((f) => flatMap.set(f.id, f as Flat));
  const floorMap = new Map<string, Floor>();
  (floors.data ?? []).forEach((f) => floorMap.set(f.id, f as Floor));

  return rows.map((t) => {
    const flat = flatMap.get(t.flat_id) ?? null;
    return {
      ...t,
      tenant: tenantMap.get(t.tenant_id) ?? null,
      flat,
      floor: flat ? (floorMap.get(flat.floor_id) ?? null) : null,
    } as TenancyWithDetails;
  });
}

/** Previous calendar month's monthly reading for a tenancy, else initial. */
export async function previousReadingForTenancy(tenancyId: string, currentMonthKey: string) {
  const [y, m] = currentMonthKey.split("-").map(Number);
  const prev = new Date(y, m - 1 - 1, 1);
  const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-01`;
  const { data: prevMonthly } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .eq("reading_type", "monthly")
    .eq("reading_month", prevKey)
    .maybeSingle();
  if (prevMonthly) return prevMonthly as ElectricityMeter;

  const { data: initial } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .eq("reading_type", "initial")
    .limit(1);
  return (initial?.[0] as ElectricityMeter | undefined) ?? null;
}

/** This month's monthly reading row for a tenancy (already submitted?). */
export async function thisMonthReadingForTenancy(tenancyId: string, currentMonthKey: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .eq("reading_type", "monthly")
    .eq("reading_month", currentMonthKey)
    .maybeSingle();
  if (error) throw error;
  return data as ElectricityMeter | null;
}

/** Bill row for a month for a tenancy. Web stores `bills.month` as `YYYY-MM`;
 * legacy mobile rows used `YYYY-MM-01`. Check both so neither is missed. */
export async function billForTenancyMonth(tenancyId: string, monthKeyOrBillMonth: string) {
  const billMonth = monthKeyOrBillMonth.slice(0, 7);
  const legacy = `${billMonth}-01`;
  const { data, error } = await supabase
    .from("bills")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .in("month", [billMonth, legacy])
    .maybeSingle();
  if (error) throw error;
  return data as Bill | null;
}

// ── Meters / bills ─────────────────────────────────────────

export async function hasAnyReadingForFlat(flatId: string, submittedBy?: string) {
  let q = supabase.from("electricity_meters").select("id").eq("flat_id", flatId).limit(1);
  if (submittedBy) q = q.eq("submitted_by", submittedBy);
  const { data, error } = await q;
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function hasInitialReading(flatId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("id")
    .eq("flat_id", flatId)
    .eq("reading_type", "initial")
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/** Fetch the initial baseline reading row for a flat (reading_type = 'initial'). */
export async function getInitialReadingForFlat(flatId: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("flat_id", flatId)
    .eq("reading_type", "initial")
    .order("submitted_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as ElectricityMeter | null) ?? null;
}

export async function previousReadingForFlat(flatId: string, currentMonthKey: string) {
  // Exact web baseline: previous calendar month's monthly reading, else initial.
  // Mirrors web reading/page.tsx prevMonthKey → initial fallback (no "latest != current" scan).
  const [y, m] = currentMonthKey.split("-").map(Number);
  const prev = new Date(y, m - 1 - 1, 1);
  const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-01`;
  const { data: prevMonthly } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("flat_id", flatId)
    .eq("reading_type", "monthly")
    .eq("reading_month", prevKey)
    .maybeSingle();
  if (prevMonthly) return prevMonthly as ElectricityMeter;

  const { data: initial } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("flat_id", flatId)
    .eq("reading_type", "initial")
    .limit(1);
  return (initial?.[0] as ElectricityMeter | undefined) ?? null;
}

/** This month's monthly reading row (already submitted?). Mirrors web `thisMonthRes`. */
export async function thisMonthReadingForFlat(flatId: string, currentMonthKey: string) {
  const { data, error } = await supabase
    .from("electricity_meters")
    .select("*")
    .eq("flat_id", flatId)
    .eq("reading_type", "monthly")
    .eq("reading_month", currentMonthKey)
    .maybeSingle();
  if (error) throw error;
  return data as ElectricityMeter | null;
}

/**
 * Bill row for a month. Web stores `bills.month` as `YYYY-MM`;
 * legacy mobile rows used `YYYY-MM-01`. Check both so neither is missed.
 */
export async function billForFlatMonth(flatId: string, monthKeyOrBillMonth: string) {
  const billMonth = monthKeyOrBillMonth.slice(0, 7);
  const legacy = `${billMonth}-01`;
  const { data, error } = await supabase
    .from("bills")
    .select("*")
    .eq("flat_id", flatId)
    .in("month", [billMonth, legacy])
    .maybeSingle();
  if (error) throw error;
  return data as Bill | null;
}

export async function submitInitialReading(input: {
  flatId: string;
  submittedBy: string;
  readingValue: number;
  photoUrl?: string | null;
}) {
  // Mirrors web onboarding: numeric value, photo path stored, reading_month null.
  const val = Number(input.readingValue);
  if (!Number.isFinite(val) || val < 0) throw new Error("Please enter a valid meter reading");
  const { data, error } = await supabase
    .from("electricity_meters")
    .insert({
      flat_id: input.flatId,
      reading_value: val,
      reading_photo_url: input.photoUrl ?? null,
      submitted_by: input.submittedBy,
      submitted_at: new Date().toISOString(),
      reading_type: "initial",
      reading_month: null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as ElectricityMeter;
}

export async function submitMonthlyReading(input: {
  flatId: string;
  submittedBy: string;
  readingValue: number;
  month: string;
  photoUrl?: string | null;
}) {
  // Exact web flow (tenant-dashboard/reading/page.tsx onSubmit):
  // 1. round to 2 decimals, validate >= baseline (prev-month monthly else initial)
  // 2. upsert monthly reading (update this-month row on re-upload, else insert)
  // 3. create locked bill if none, or recalc + relock if unlocked. No Math.round on charge.
  // 4. rollback inserted reading on bill failure (photo cleanup happens in UI/storage layer).
  const newVal = parseFloat(Number(input.readingValue).toFixed(2));
  if (!Number.isFinite(newVal)) throw new Error("Please enter a valid meter reading");
  const prev = await previousReadingForFlat(input.flatId, input.month);
  const prevVal = prev?.reading_value ?? 0;
  if (newVal < prevVal) {
    throw new Error(`Reading cannot be lower than the previous reading (${prevVal} kWh)`);
  }
  if (!input.photoUrl) throw new Error("Please attach a meter photo before submitting");

  const building = await buildingOfFlat(input.flatId);
  const rate = building?.rate_per_unit ?? 0;
  const flat = await getFlat(input.flatId);
  const rent = flat?.rent_amount ?? 0;
  const units = newVal - prevVal;
  const charge = units * rate;
  const total = rent + charge;
  const billMonth = input.month.slice(0, 7); // web: YYYY-MM

  const { data: thisMonth } = await supabase
    .from("electricity_meters")
    .select("id")
    .eq("flat_id", input.flatId)
    .eq("reading_type", "monthly")
    .eq("reading_month", input.month)
    .maybeSingle();

  let insertedReadingId: string | null = null;
  let meter: ElectricityMeter;
  if ((thisMonth as { id: string } | null)?.id) {
    const { data, error: mErr } = await supabase
      .from("electricity_meters")
      .update({
        reading_value: newVal,
        reading_photo_url: input.photoUrl,
        submitted_by: input.submittedBy,
        submitted_at: new Date().toISOString(),
      })
      .eq("id", (thisMonth as { id: string }).id)
      .select("*")
      .single();
    if (mErr) throw new Error(`Reading update failed: ${mErr.message}`);
    meter = data as ElectricityMeter;
  } else {
    const { data, error: mErr } = await supabase
      .from("electricity_meters")
      .insert({
        flat_id: input.flatId,
        reading_value: newVal,
        reading_photo_url: input.photoUrl,
        submitted_by: input.submittedBy,
        submitted_at: new Date().toISOString(),
        reading_type: "monthly",
        reading_month: input.month,
      })
      .select("*")
      .single();
    if (mErr) throw new Error(`Reading save failed: ${mErr.message}`);
    meter = data as ElectricityMeter;
    insertedReadingId = meter.id;
  }

  try {
    const { data: tenant } = await supabase
      .from("tenants")
      .select("*")
      .eq("flat_id", input.flatId)
      .eq("status", "active")
      .maybeSingle();

    if (tenant) {
      const existing = await billForFlatMonth(input.flatId, input.month);

      // Production `bills` has no `units` column — charge encodes consumption.
      if (!existing) {
        const { error: bErr } = await supabase.from("bills").insert({
          flat_id: input.flatId,
          tenant_id: (tenant as Tenant).id,
          month: billMonth,
          rent_amount: rent,
          electricity_charge: charge,
          total_amount: total,
          status: "pending",
          payment_method: "manual",
          razorpay_payment_id: null,
          is_locked: true,
        });
        if (bErr) throw new Error(`Bill creation failed: ${bErr.message}`);
      } else if (!(existing as Bill).is_locked) {
        const { error: bErr } = await supabase
          .from("bills")
          .update({ electricity_charge: charge, total_amount: total, is_locked: true })
          .eq("id", (existing as Bill).id);
        if (bErr) throw new Error(`Bill update failed: ${bErr.message}`);
      }
    }
  } catch (e) {
    if (insertedReadingId) {
      await supabase.from("electricity_meters").delete().eq("id", insertedReadingId);
    }
    throw e;
  }

  return meter as ElectricityMeter;
}

export async function billsOfTenant(tenantId: string) {
  const { data, error } = await supabase
    .from("bills")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("month", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Bill[];
}

export async function markBillPaid(billId: string, method: "manual" | "razorpay" = "manual") {
  // Use new immutable version
  const result = await markBillPaidImmutable(billId, method, method === "razorpay" ? `pay_local_${Date.now()}` : null);
  if (!result.success) throw new Error(result.error);
}

export async function lockBill(billId: string) {
  const { error } = await supabase.from("bills").update({ is_locked: true }).eq("id", billId);
  if (error) throw error;
}

export async function listOwnerBills(ownerId: string, month?: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const flats: Flat[] = [];
  for (const b of buildings) flats.push(...(await flatsOfBuilding(b.id)));
  const flatIds = flats.map((f) => f.id);
  if (flatIds.length === 0) return [] as Bill[];
  let q = supabase.from("bills").select("*").in("flat_id", flatIds);
  if (month) {
    // Web uses YYYY-MM, legacy mobile used YYYY-MM-01. Match both.
    const billMonth = month.slice(0, 7);
    q = q.in("month", [billMonth, `${billMonth}-01`]);
  }
  const { data, error } = await q.order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Bill[];
}

// ── Owner dashboard (single portfolio fetch, no duplicate building/flat reads) ──

export async function ownerDashboardSnapshot(ownerId: string) {
  const buildings = await listOwnerBuildings(ownerId);
  const flatGroups = await Promise.all(buildings.map((building) => flatsOfBuilding(building.id)));
  const flats = flatGroups.flat();
  const buildingIds = buildings.map((building) => building.id);
  const flatIds = flats.map((flat) => flat.id);

  const [tenantRes, billRes, joinRes] = await Promise.all([
    flatIds.length
      ? supabase.from("tenants").select("*").in("flat_id", flatIds)
      : Promise.resolve({ data: [], error: null }),
    flatIds.length
      ? supabase.from("bills").select("*").in("flat_id", flatIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    buildingIds.length
      ? supabase.from("join_requests").select("*").in("building_id", buildingIds).eq("status", "pending").order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  for (const [label, result] of Object.entries({ tenants: tenantRes, bills: billRes, requests: joinRes })) {
    if (result.error) throw new Error(`${label}: ${result.error.message}`);
  }

  const requests = (joinRes.data ?? []) as JoinRequest[];
  return {
    buildings,
    flats,
    tenants: (tenantRes.data ?? []) as Tenant[],
    bills: (billRes.data ?? []) as Bill[],
    joins: requests.filter((request) => !isMoveOutRequest(request)),
    moves: requests.filter((request) => isMoveOutRequest(request)),
  };
}

// ── Conversations & Messages ───────────────────────────────

export const MESSAGES_TABLE_AVAILABLE = true;

const MAX_MESSAGE_LENGTH = 2000;

/** Get (or create) the conversation for a tenancy via a SECURITY DEFINER RPC.
 * All participant IDs are derived server-side from the tenancy record; never trusted from the client. */
export async function getOrCreateConversationForTenancy(tenancyId: string): Promise<Conversation | null> {
  const { data, error } = await supabase
    .rpc("get_or_create_conversation_for_tenancy", { p_tenancy_id: tenancyId })
    .single();
  if (error) throw error;
  return data as Conversation;
}

/** List conversations for the signed-in user (owner or tenant), with last message and unread count. */
export async function listConversationsForUser(userId: string, role: "owner" | "tenant"): Promise<ConversationWithLastMessage[]> {
  let query = supabase.from("conversations").select("*").order("updated_at", { ascending: false });

  if (role === "tenant") {
    query = query.eq("tenant_id", userId);
  } else {
    // Owner: conversations where they are the recorded owner
    query = query.eq("owner_id", userId);
  }

  const { data: conversations, error } = await query;
  if (error) throw error;
  if (!conversations?.length) return [];

  const convs = conversations as unknown as Conversation[];
  const convIds = convs.map((c) => c.id);

  // Fetch last message per conversation
  const { data: messages } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, content, created_at, read_at")
    .in("conversation_id", convIds)
    .order("created_at", { ascending: false });

  const allMsgs = (messages ?? []) as DbMessage[];
  const lastByConv = new Map<string, DbMessage>();
  for (const m of allMsgs) {
    if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m);
  }

  // Unread counts: incoming messages with read_at null
  const { data: unreadRows } = await supabase
    .from("messages")
    .select("conversation_id, sender_id, read_at")
    .in("conversation_id", convIds)
    .is("read_at", null);

  const unreadByConv = new Map<string, number>();
  for (const u of (unreadRows ?? [])) {
    if (u.sender_id === userId) continue; // only count incoming as unread
    unreadByConv.set(u.conversation_id, (unreadByConv.get(u.conversation_id) ?? 0) + 1);
  }

  // Resolve participant names, building names, flat numbers
  const tenantIds = [...new Set(convs.map((c) => c.tenant_id))];
  const ownerIds = [...new Set(convs.map((c) => c.owner_id))];
  const buildingIds = [...new Set(convs.map((c) => c.building_id))];

  const { data: tenantRows } = await supabase.from("tenants").select("id, auth_user_id, full_name").in("auth_user_id", tenantIds);
  const tenantByAuthId = new Map<string, string>();
  for (const t of (tenantRows ?? [])) {
    tenantByAuthId.set((t as { auth_user_id: string; full_name: string }).auth_user_id, (t as { full_name: string }).full_name);
  }

  // Resolve owner display names from user_profiles
  const { data: ownerProfileRows } = await supabase.from("user_profiles").select("id, full_name").in("id", ownerIds);
  const ownerNameById = new Map<string, string>();
  for (const p of (ownerProfileRows ?? [])) {
    ownerNameById.set((p as { id: string; full_name: string }).id, (p as { full_name: string }).full_name);
  }

  const { data: buildingRows } = await supabase.from("buildings").select("id, name").in("id", buildingIds);
  const buildingById = new Map<string, string>();
  for (const b of (buildingRows ?? [])) {
    buildingById.set((b as { id: string; name: string }).id, (b as { name: string }).name);
  }

  // Flat numbers via tenancies -> flats
  const tenancyIds = [...new Set(convs.map((c) => c.tenancy_id))];
  const { data: tenancyRows } = await supabase.from("tenancies").select("id, flat_id").in("id", tenancyIds);
  const tenancyFlatById = new Map<string, string | null>();
  for (const t of (tenancyRows ?? [])) {
    tenancyFlatById.set((t as { id: string; flat_id: string }).id, (t as { flat_id: string }).flat_id);
  }
  const flatIds = [...new Set([...tenancyFlatById.values()].filter(Boolean) as string[])];
  const { data: flatRows } = await supabase.from("flats").select("id, flat_number").in("id", flatIds);
  const flatNumberById = new Map<string, string>();
  for (const f of (flatRows ?? [])) {
    flatNumberById.set((f as { id: string; flat_number: string }).id, (f as { flat_number: string }).flat_number);
  }

  return convs.map((c) => {
    const last = lastByConv.get(c.id);
    const otherParticipantId = role === "tenant" ? c.owner_id : c.tenant_id;
    const otherParticipantName =
      role === "tenant"
        ? ownerNameById.get(c.owner_id) ?? "Property owner"
        : tenantByAuthId.get(c.tenant_id) ?? "Tenant";
    const lastMessage = last
      ? {
          ...last,
          sender_name: last.sender_id === c.owner_id ? (ownerNameById.get(c.owner_id) ?? "") : (tenantByAuthId.get(c.tenant_id) ?? ""),
          is_read: !!last.read_at,
        }
      : null;
    return {
      ...c,
      other_participant_name: otherParticipantName,
      building_name: buildingById.get(c.building_id) ?? "",
      flat_number: tenancyFlatById.get(c.tenancy_id) ? flatNumberById.get(tenancyFlatById.get(c.tenancy_id)!) ?? null : null,
      last_message: lastMessage,
      last_message_at: last?.created_at ?? null,
      unread_count: unreadByConv.get(c.id) ?? 0,
    };
  });
}

/** Fetch paginated message history for a conversation.
 * Returns the NEWEST pageSize messages, ordered oldest to newest for display. */
export async function listMessagesForConversation(
  conversationId: string,
  { pageSize = 50, before }: { pageSize?: number; before?: string },
): Promise<DbMessage[]> {
  let query = supabase
    .from("messages")
    .select("id, conversation_id, sender_id, content, created_at, read_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false });

  if (before) {
    query = query.lt("created_at", before);
  }

  query = query.limit(pageSize);

  const { data, error } = await query;
  if (error) throw error;
  // Reverse so the UI renders oldest to newest.
  return ((data ?? []) as DbMessage[]).reverse();
}

/** Send a text message in a conversation. Validates content server-side via RLS. */
export async function sendConversationMessage(input: {
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
}): Promise<ConversationMessage> {
  const contentTrimmed = input.content.trim();
  if (!contentTrimmed) throw new Error("Message cannot be empty");
  if (contentTrimmed.length > MAX_MESSAGE_LENGTH) throw new Error("Message too long");

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversationId,
      sender_id: input.senderId,
      content: contentTrimmed,
    })
    .select("id, conversation_id, sender_id, content, created_at, read_at")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    conversation_id: data.conversation_id,
    sender_id: data.sender_id,
    sender_name: input.senderName,
    content: data.content,
    created_at: data.created_at,
    read_at: data.read_at,
    is_read: !!data.read_at,
  } as ConversationMessage;
}

/** Mark incoming messages in a conversation as read via a SECURITY DEFINER RPC.
 * Only updates read_at on eligible incoming messages; never modifies content, sender_id, conversation_id, or created_at. */
export async function markConversationMessagesRead(conversationId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_conversation_messages_read", { p_conversation_id: conversationId });
  if (error) throw error;
}

/** Delete all private messages belonging to conversations for a given tenancy.
 * Used for move-out cleanup: preserves broadcasts and conversation rows, removes only message content. */
export async function deleteMessagesForTenancy(tenancyId: string): Promise<void> {
  const { data: conversations, error: convError } = await supabase
    .from("conversations")
    .select("id")
    .eq("tenancy_id", tenancyId);
  if (convError) throw convError;

  const convIds = (conversations ?? []).map((c) => c.id);
  if (convIds.length === 0) return;

  const { error } = await supabase.from("messages").delete().in("conversation_id", convIds);
  if (error) throw error;
}

/** Legacy broadcast helpers retained for compatibility with existing screens. */
export async function messagesForBuilding(_buildingId: string): Promise<Message[]> {
  return [];
}

export async function threadWithUser(
  _buildingId: string,
  _otherAuthId: string,
  _selfId: string,
): Promise<Message[]> {
  return [];
}

export async function sendMessage(_input: {
  sender_id: string;
  sender_name: string;
  recipient_id: string | null;
  building_id: string;
  content: string;
  is_broadcast?: boolean;
}): Promise<Message> {
  throw new Error(
    "Messages are not in the production database yet. Add a public.messages table (matching the web app) to enable chat.",
  );
}

export async function markMessagesRead(_ids: string[]) {
  return;
}

// ── Plans (read-only) ──────────────────────────────────────

export async function listActivePlans() {
  const { data, error } = await supabase
    .from("plans")
    .select("*")
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Plan[];
}

export async function currentSubscription(ownerId: string) {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*, plan:plans(*)")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  const rows = (data ?? []) as SubscriptionWithPlan[];
  // Prefer access-granting statuses (web SUBSCRIPTION_ACCESS_STATUSES), then any row.
  return (
    rows.find((r) => ["active", "authenticated"].includes(String(r.status).toLowerCase())) ??
    rows.find((r) => ["pending", "created"].includes(String(r.status).toLowerCase())) ??
    rows[0] ??
    null
  );
}

export async function updateProfileFields(
  userId: string,
  patch: Partial<{ full_name: string; email: string | null; avatar_url: string | null }>,
) {
  const { error } = await supabase.from("user_profiles").update(patch).eq("id", userId);
  if (error) throw error;
}

/** Alias used by Settings screen. */
export async function updateProfile(userId: string, patch: Partial<{ full_name: string }>) {
  return updateProfileFields(userId, patch);
}

/** Request email change OTP via Supabase Auth. */
export async function requestEmailOtp(userId: string, newEmail: string) {
  const { error } = await supabase.auth.updateUser({ email: newEmail });
  if (error) throw error;
}

/** Verify email change OTP via Supabase Auth. */
export async function verifyEmailOtp(userId: string, newEmail: string, otp: string) {
  const { error } = await supabase.auth.verifyOtp({ email: newEmail, token: otp, type: "email_change" });
  if (error) throw error;
}

/** Request phone change OTP via Supabase Auth. */
export async function requestPhoneOtp(userId: string, phone: string) {
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) throw error;
}

/** Verify phone change OTP via Supabase Auth. */
export async function verifyPhoneOtp(userId: string, phone: string, otp: string) {
  const { error } = await supabase.auth.verifyOtp({ phone, token: otp, type: "phone_change" });
  if (error) throw error;
}

/** Change password via Supabase Auth. */
export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

// ── Reading Window & Carry-Forward Billing ──────────────────

export interface CarryForwardCalculation {
  success: boolean;
  last_reading_value?: number;
  last_reading_month?: string;
  current_reading_value?: number;
  units_consumed?: number;
  rate_per_unit?: number;
  electricity_charge?: number;
  months_covered?: string[];
  last_billed_reading_id?: string;
  error?: string;
}

export interface SubmitReadingResult {
  success: boolean;
  reading?: ElectricityMeter;
  units_consumed?: number;
  electricity_charge?: number;
  total_amount?: number;
  months_covered?: string[];
  window_status?: string;
  error?: string;
}

/** Get reading window status for a flat and month (server-authoritative, IST). */
export async function getReadingWindowStatus(
  flatId: string,
  month: string  // YYYY-MM format
): Promise<ReadingWindowStatus> {
  const { data, error } = await supabase.rpc("get_reading_window_status", {
    p_flat_id: flatId,
    p_month: month,
  });
  if (error) throw error;
  return data as ReadingWindowStatus;
}

/** Get last confirmed reading before a given month. */
export async function getLastConfirmedReading(
  flatId: string,
  beforeMonth: string  // YYYY-MM format
): Promise<ElectricityMeter | null> {
  const { data, error } = await supabase.rpc("get_last_confirmed_reading", {
    p_flat_id: flatId,
    p_before_month: beforeMonth,
  });
  if (error) throw error;
  return (data as ElectricityMeter[])?.[0] ?? null;
}

/** Calculate carry-forward electricity charge from last confirmed reading. */
export async function calculateCarryForwardCharge(
  flatId: string,
  currentReadingValue: number,
  currentMonth: string  // YYYY-MM format
): Promise<CarryForwardCalculation> {
  const { data, error } = await supabase.rpc("calculate_carry_forward_charge", {
    p_flat_id: flatId,
    p_current_reading_value: currentReadingValue,
    p_current_month: currentMonth,
  });
  if (error) throw error;
  return data as CarryForwardCalculation;
}

/** Submit monthly reading with window enforcement and carry-forward support. */
export async function submitMonthlyReadingWithWindow(input: {
  flatId: string;
  submittedBy: string;
  readingValue: number;
  month: string;  // YYYY-MM format
  photoUrl: string;
}): Promise<SubmitReadingResult> {
  const { data, error } = await supabase.rpc("submit_monthly_reading_with_window", {
    p_flat_id: input.flatId,
    p_submitted_by: input.submittedBy,
    p_reading_value: input.readingValue,
    p_month: input.month,
    p_photo_url: input.photoUrl,
  });
  if (error) throw error;
  return data as SubmitReadingResult;
}

/** Mark reading as missed (called after grace period expires). */
export async function markReadingMissed(
  flatId: string,
  month: string  // YYYY-MM format
): Promise<{ success: boolean; reading_id?: string; bill_id?: string; message?: string; error?: string }> {
  const { data, error } = await supabase.rpc("mark_reading_missed", {
    p_flat_id: flatId,
    p_month: month,
  });
  if (error) throw error;
  return data as { success: boolean; reading_id?: string; bill_id?: string; message?: string; error?: string };
}

/** Request reading correction (owner). */
export async function requestReadingCorrection(
  billId: string,
  reason: string
): Promise<{ success: boolean; correction_id?: string; message?: string; error?: string }> {
  const { data, error } = await supabase.rpc("request_reading_correction", {
    p_bill_id: billId,
    p_reason: reason,
  });
  if (error) throw error;
  return data as { success: boolean; correction_id?: string; message?: string; error?: string };
}

/** Submit corrected reading (tenant). */
export async function submitCorrectedReading(
  correctionId: string,
  newReadingValue: number,
  photoUrl: string
): Promise<{ success: boolean; message?: string; reading?: ElectricityMeter; error?: string }> {
  const { data, error } = await supabase.rpc("submit_corrected_reading", {
    p_correction_id: correctionId,
    p_new_reading_value: newReadingValue,
    p_photo_url: photoUrl,
  });
  if (error) throw error;
  return data as { success: boolean; message?: string; reading?: ElectricityMeter; error?: string };
}

/** Finalize bill (owner review before payment). */
export async function finalizeBill(
  billId: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const { data, error } = await supabase.rpc("finalize_bill", {
    p_bill_id: billId,
  });
  if (error) throw error;
  return data as { success: boolean; message?: string; error?: string };
}

/** Mark bill as paid and immutable. */
export async function markBillPaidImmutable(
  billId: string,
  method: "manual" | "razorpay" = "manual",
  razorpayPaymentId?: string | null
): Promise<{ success: boolean; message?: string; error?: string }> {
  const { data, error } = await supabase.rpc("mark_bill_paid_immutable", {
    p_bill_id: billId,
    p_method: method,
    p_razorpay_payment_id: razorpayPaymentId,
  });
  if (error) throw error;
  return data as { success: boolean; message?: string; error?: string };
}

/** Get reading corrections for a bill. */
export async function getReadingCorrections(billId: string) {
  const { data, error } = await supabase
    .from("reading_corrections")
    .select("*")
    .eq("bill_id", billId)
    .order("requested_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as import("@/data/types").ReadingCorrection[];
}

// ── Announcements ──────────────────────────────────────────

/** List announcements for a building, newest first. */
export async function listAnnouncementsForBuilding(buildingId: string): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from("announcements")
    .select("*")
    .eq("building_id", buildingId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Announcement[];
}

/** Create an announcement for a building (owner only). */
export async function createAnnouncement(input: {
  buildingId: string;
  ownerId: string;
  title: string;
  content: string;
}): Promise<Announcement> {
  const titleTrimmed = input.title.trim();
  const contentTrimmed = input.content.trim();
  if (!titleTrimmed) throw new Error("Title cannot be empty");
  if (!contentTrimmed) throw new Error("Content cannot be empty");
  if (contentTrimmed.length > 2000) throw new Error("Content too long");

  const { data, error } = await supabase
    .from("announcements")
    .insert({
      building_id: input.buildingId,
      owner_id: input.ownerId,
      title: titleTrimmed,
      content: contentTrimmed,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Announcement;
}

/** Delete an announcement. Only the owner who owns the announcement may delete it. */
export async function deleteAnnouncement(announcementId: string, ownerId: string): Promise<void> {
  const { error } = await supabase
    .from("announcements")
    .delete()
    .eq("id", announcementId)
    .eq("owner_id", ownerId);
  if (error) throw error;
}

// ── Disputes ───────────────────────────────────────────────

/** List disputes for the signed-in user (owner or tenant), with last message and unread count.
 * For tenants, userId is the auth user ID; we resolve the tenant record ID via tenants.auth_user_id.
 * For owners, userId is the auth user ID and we filter by owner_id directly. */
export async function listDisputesForUser(userId: string, role: "owner" | "tenant"): Promise<DisputeWithLastMessage[]> {
  let query = supabase.from("disputes").select("*").order("updated_at", { ascending: false });

  if (role === "tenant") {
    // Resolve the tenant record ID from auth_user_id
    const { data: tenantRow } = await supabase
      .from("tenants")
      .select("id")
      .eq("auth_user_id", userId)
      .maybeSingle();
    if (!tenantRow) return [];
    query = query.eq("tenant_id", (tenantRow as { id: string }).id);
  } else {
    query = query.eq("owner_id", userId);
  }

  const { data: disputes, error } = await query;
  if (error) throw error;
  if (!disputes?.length) return [];

  const ds = disputes as unknown as Dispute[];
  const disputeIds = ds.map((d) => d.id);

  // Fetch last message per dispute
  const { data: messages, error: messagesError } = await supabase
    .from("dispute_messages")
    .select("id, dispute_id, sender_id, content, created_at, read_at")
    .in("dispute_id", disputeIds)
    .order("created_at", { ascending: false });

  if (messagesError) throw messagesError;

  const allMsgs = (messages ?? []) as DisputeMessage[];
  const lastByDispute = new Map<string, DisputeMessage>();
  for (const m of allMsgs) {
    if (!lastByDispute.has(m.dispute_id)) lastByDispute.set(m.dispute_id, m);
  }

  // Unread counts: incoming messages with read_at null
  const { data: unreadRows, error: unreadError } = await supabase
    .from("dispute_messages")
    .select("dispute_id, sender_id, read_at")
    .in("dispute_id", disputeIds)
    .is("read_at", null);

  if (unreadError) throw unreadError;

  const unreadByDispute = new Map<string, number>();
  for (const u of (unreadRows ?? [])) {
    if (u.sender_id === userId) continue;
    unreadByDispute.set(u.dispute_id, (unreadByDispute.get(u.dispute_id) ?? 0) + 1);
  }

  // Resolve participant names, building names, flat numbers
  const tenantIds = [...new Set(ds.map((d) => d.tenant_id))];
  const ownerIds = [...new Set(ds.map((d) => d.owner_id))];
  const buildingIds = [...new Set(ds.map((d) => d.building_id))];

  const { data: tenantRows } = await supabase.from("tenants").select("id, auth_user_id, full_name").in("id", tenantIds);
  const tenantById = new Map<string, string>();
  for (const t of (tenantRows ?? [])) {
    tenantById.set((t as { id: string; full_name: string }).id, (t as { full_name: string }).full_name);
  }

  const { data: ownerProfileRows } = await supabase.from("user_profiles").select("id, full_name").in("id", ownerIds);
  const ownerNameById = new Map<string, string>();
  for (const p of (ownerProfileRows ?? [])) {
    ownerNameById.set((p as { id: string; full_name: string }).id, (p as { full_name: string }).full_name);
  }

  const { data: buildingRows } = await supabase.from("buildings").select("id, name").in("id", buildingIds);
  const buildingById = new Map<string, string>();
  for (const b of (buildingRows ?? [])) {
    buildingById.set((b as { id: string; name: string }).id, (b as { name: string }).name);
  }

  const tenancyIds = [...new Set(ds.map((d) => d.tenancy_id))];
  const { data: tenancyRows } = await supabase.from("tenancies").select("id, flat_id").in("id", tenancyIds);
  const tenancyFlatById = new Map<string, string | null>();
  for (const t of (tenancyRows ?? [])) {
    tenancyFlatById.set((t as { id: string; flat_id: string }).id, (t as { flat_id: string }).flat_id);
  }
  const flatIds = [...new Set([...tenancyFlatById.values()].filter(Boolean) as string[])];
  const { data: flatRows } = await supabase.from("flats").select("id, flat_number").in("id", flatIds);
  const flatNumberById = new Map<string, string>();
  for (const f of (flatRows ?? [])) {
    flatNumberById.set((f as { id: string; flat_number: string }).id, (f as { flat_number: string }).flat_number);
  }

  return ds.map((d) => {
    const last = lastByDispute.get(d.id);
    const otherParticipantId = role === "tenant" ? d.owner_id : d.tenant_id;
    const otherParticipantName =
      role === "tenant"
        ? ownerNameById.get(d.owner_id) ?? "Property owner"
        : tenantById.get(d.tenant_id) ?? "Tenant";
    const lastMessage = last
      ? {
          ...last,
          sender_name: last.sender_id === d.owner_id ? (ownerNameById.get(d.owner_id) ?? "") : (tenantById.get(d.tenant_id) ?? ""),
          is_read: !!last.read_at,
        }
      : null;
    return {
      ...d,
      other_participant_name: otherParticipantName,
      building_name: buildingById.get(d.building_id) ?? "",
      flat_number: tenancyFlatById.get(d.tenancy_id) ? flatNumberById.get(tenancyFlatById.get(d.tenancy_id)!) ?? null : null,
      last_message: lastMessage,
      last_message_at: last?.created_at ?? null,
      unread_count: unreadByDispute.get(d.id) ?? 0,
    };
  });
}

/** Fetch paginated dispute message history.
 * Returns the newest `pageSize` messages first, reversed into chronological order
 * for display. Use the `before` cursor (oldest displayed message's created_at)
 * to load older pages without duplicates or gaps. */
export async function listDisputeMessages(disputeId: string, { pageSize = 50, before }: { pageSize?: number; before?: string }): Promise<DisputeMessage[]> {
  let query = supabase
    .from("dispute_messages")
    .select("id, dispute_id, sender_id, content, created_at, read_at")
    .eq("dispute_id", disputeId)
    .order("created_at", { ascending: false });

  if (before) {
    query = query.lt("created_at", before);
  }

  query = query.limit(pageSize);

  const { data, error } = await query;
  if (error) throw error;
  // Reverse so the array is in chronological order (oldest first) for display.
  return ((data ?? []) as DisputeMessage[]).reverse();
}

/** Send a dispute message. */
export async function sendDisputeMessage(input: {
  disputeId: string;
  senderId: string;
  senderName: string;
  content: string;
}): Promise<DisputeMessageUI> {
  const contentTrimmed = input.content.trim();
  if (!contentTrimmed) throw new Error("Message cannot be empty");
  if (contentTrimmed.length > 2000) throw new Error("Message too long");

  const { data, error } = await supabase
    .from("dispute_messages")
    .insert({
      dispute_id: input.disputeId,
      sender_id: input.senderId,
      content: contentTrimmed,
    })
    .select("id, dispute_id, sender_id, content, created_at, read_at")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    dispute_id: data.dispute_id,
    sender_id: data.sender_id,
    sender_name: input.senderName,
    content: data.content,
    created_at: data.created_at,
    read_at: data.read_at,
    is_read: !!data.read_at,
  } as DisputeMessageUI;
}

/** Mark incoming dispute messages as read via a dedicated SECURITY DEFINER RPC. */
export async function markDisputeMessagesRead(disputeId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_dispute_messages_read", { p_dispute_id: disputeId });
  if (error) throw error;
}

/** Create a dispute for a tenancy with server-side authorization.
 * The caller must be a participant in the tenancy (building owner or tenant).
 * Participant IDs are resolved server-side; never trusted from the client. */
export async function createDispute(input: {
  tenancyId: string;
  title: string;
}): Promise<Dispute> {
  const titleTrimmed = input.title.trim();
  if (!titleTrimmed) throw new Error("Title cannot be empty");
  if (titleTrimmed.length > 200) throw new Error("Title too long");

  const { data, error } = await supabase.rpc("create_dispute", {
    p_tenancy_id: input.tenancyId,
    p_title: titleTrimmed,
  });
  if (error) throw error;
  return data as Dispute;
}

/** Close a dispute via the SECURITY DEFINER close_dispute RPC.
 * Only the dispute's owner or linked tenant can close it. Changes status
 * from open to closed, preserves the row and all messages. */
export async function closeDispute(disputeId: string): Promise<Dispute> {
  const { data, error } = await supabase.rpc("close_dispute", { p_dispute_id: disputeId });
  if (error) throw error;
  return data as Dispute;
}

// ── Help Sessions ──────────────────────────────────────────

/** Get the active help session for a user in a building, if any. */
export async function getActiveHelpSession(userId: string, buildingId: string): Promise<HelpSession | null> {
  const { data, error } = await supabase
    .from("help_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("building_id", buildingId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as HelpSession | null;
}

/** List help sessions for the signed-in user (user <-> Peyren Support model), with last message and unread count.
 * userId is the auth user ID; we filter help_sessions.user_id directly. */
export async function listHelpSessionsForUser(userId: string, role: "owner" | "tenant"): Promise<HelpSessionWithLastMessage[]> {
  let query = supabase.from("help_sessions").select("*").order("updated_at", { ascending: false });

  // Help sessions are per-user (auth user ID), not per-tenant-record
  query = query.eq("user_id", userId);

  const { data: sessions, error } = await query;
  if (error) throw error;
  if (!sessions?.length) return [];

  const ss = sessions as unknown as HelpSession[];
  const sessionIds = ss.map((s) => s.id);

  // Fetch last message per session
  const { data: messages } = await supabase
    .from("help_messages")
    .select("id, session_id, sender_id, content, created_at, read_at")
    .in("session_id", sessionIds)
    .order("created_at", { ascending: false });

  const allMsgs = (messages ?? []) as HelpMessage[];
  const lastBySession = new Map<string, HelpMessage>();
  for (const m of allMsgs) {
    if (!lastBySession.has(m.session_id)) lastBySession.set(m.session_id, m);
  }

  // Unread counts: incoming messages with read_at null
  const { data: unreadRows } = await supabase
    .from("help_messages")
    .select("session_id, sender_id, read_at")
    .in("session_id", sessionIds)
    .is("read_at", null);

  const unreadBySession = new Map<string, number>();
  for (const u of (unreadRows ?? [])) {
    if (u.sender_id === userId) continue;
    unreadBySession.set(u.session_id, (unreadBySession.get(u.session_id) ?? 0) + 1);
  }

  // Resolve building names
  const buildingIds = [...new Set(ss.map((s) => s.building_id))];
  const { data: buildingRows } = await supabase.from("buildings").select("id, name").in("id", buildingIds);
  const buildingById = new Map<string, string>();
  for (const b of (buildingRows ?? [])) {
    buildingById.set((b as { id: string; name: string }).id, (b as { name: string }).name);
  }

  // Resolve flat via active tenancy linking user to building
  const tenancyLookup = await Promise.all(
    ss.map((s) =>
      supabase
        .from("tenancies")
        .select("id, flat_id")
        .eq("building_id", s.building_id)
        .eq("status", "active")
        .is("move_out_date", null)
        .maybeSingle(),
    ),
  );
  const tenancyFlatById = new Map<string, string | null>();
  ss.forEach((s, idx) => {
    const row = tenancyLookup[idx]?.data as { id: string; flat_id: string } | null;
    tenancyFlatById.set(s.id, row?.flat_id ?? null);
  });
  const flatIds = [...new Set([...tenancyFlatById.values()].filter(Boolean) as string[])];
  const { data: flatRows } = await supabase.from("flats").select("id, flat_number").in("id", flatIds);
  const flatNumberById = new Map<string, string>();
  for (const f of (flatRows ?? [])) {
    flatNumberById.set((f as { id: string; flat_number: string }).id, (f as { flat_number: string }).flat_number);
  }

  return ss.map((s) => {
    const last = lastBySession.get(s.id);
    const otherParticipantName = "Peyren Support";
    const lastMessage = last
      ? {
          ...last,
          sender_name: last.sender_id === s.user_id ? "You" : "Peyren Support",
          is_read: !!last.read_at,
        }
      : null;
    return {
      ...s,
      other_participant_name: otherParticipantName,
      building_name: buildingById.get(s.building_id) ?? "",
      flat_number: tenancyFlatById.get(s.id) ? flatNumberById.get(tenancyFlatById.get(s.id)!) ?? null : null,
      last_message: lastMessage,
      last_message_at: last?.created_at ?? null,
      unread_count: unreadBySession.get(s.id) ?? 0,
    };
  });
}

/** Get active tenants with their tenancy and building info for a given owner. */
export async function getActiveTenantsForOwner(ownerId: string) {
  const { data, error } = await supabase
    .from("tenancies")
    .select(`
      id,
      status,
      move_out_date,
      flat_id,
      tenant_id,
      building_id,
      created_at,
      tenants!inner(full_name),
      flats!inner(flat_number),
      buildings!inner(name)
    `)
    .eq("status", "active")
    .is("move_out_date", null)
    .order("created_at", { ascending: false });
  if (error) throw error;

  // Filter to only those in buildings owned by this owner
  const buildings = await listOwnerBuildings(ownerId);
  const buildingIds = new Set(buildings.map((b) => b.id));

  return (data ?? [])
    .filter((t: any) => buildingIds.has(t.building_id))
    .map((t: any) => ({
      id: t.id,
      tenant_id: t.tenant_id,
      building_id: t.building_id,
      flat_id: t.flat_id,
      status: t.status,
      move_out_date: t.move_out_date,
      created_at: t.created_at,
      tenant_name: t.tenants?.full_name ?? "",
      flat_number: t.flats?.flat_number ?? "",
      building_name: t.buildings?.name ?? "",
    }));
}

/** Create a conversation for a tenancy (or get existing one via RPC). */
export async function createOrGetConversationForTenancy(tenancyId: string): Promise<Conversation | null> {
  // First, try to get existing conversation
  const { data: existing, error: existingError } = await supabase
    .from("conversations")
    .select("*")
    .eq("tenancy_id", tenancyId)
    .single();

  if (!existingError && existing) {
    return existing as Conversation;
  }

  // Try RPC first
  const { data, error } = await supabase
    .rpc("get_or_create_conversation_for_tenancy", { p_tenancy_id: tenancyId })
    .single();

  if (error) {
    // If RPC fails, create conversation directly by resolving tenant and building
    // This is a fallback for when the RPC is not available
    const { data: tenancyData, error: tenancyError } = await supabase
      .from("tenancies")
      .select("tenant_id, building_id")
      .eq("id", tenancyId)
      .single();

    if (tenancyError) throw tenancyError;

    // Get tenant's auth_user_id (tenant_id in conversations is the auth user ID)
    const { data: tenantData, error: tenantError } = await supabase
      .from("tenants")
      .select("auth_user_id")
      .eq("id", tenancyData.tenant_id)
      .single();

    if (tenantError) throw tenantError;

    // Get building owner_id
    const { data: buildingData, error: buildingError } = await supabase
      .from("buildings")
      .select("owner_id")
      .eq("id", tenancyData.building_id)
      .single();

    if (buildingError) throw buildingError;

    // Create conversation - tenant_id is the auth user ID
    const { data: created, error: createError } = await supabase
      .from("conversations")
      .insert({
        tenancy_id: tenancyId,
        building_id: tenancyData.building_id,
        owner_id: buildingData.owner_id,
        tenant_id: tenantData.auth_user_id,
      })
      .select("*")
      .single();

    if (createError) throw createError;
    return created as Conversation;
  }

  return data as Conversation;
}

/** Create a new help session (user <-> Peyren Support model). */
export async function createHelpSession(input: {
  buildingId: string;
  userId: string;
}): Promise<HelpSession> {
  const { data, error } = await supabase
    .from("help_sessions")
    .insert({
      building_id: input.buildingId,
      user_id: input.userId,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as HelpSession;
}

/** End a help session (deletes messages and attachments). */
export async function endHelpSession(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc("end_help_session", { p_session_id: sessionId });
  if (error) throw error;
}

/** Fetch help messages for a session. */
export async function listHelpMessages(sessionId: string, { pageSize = 50, before }: { pageSize?: number; before?: string }): Promise<HelpMessage[]> {
  let query = supabase
    .from("help_messages")
    .select("id, session_id, sender_id, content, created_at, read_at")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (before) {
    query = query.lt("created_at", before);
  }

  query = query.limit(pageSize);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as HelpMessage[];
}

/** Send a help message. */
export async function sendHelpMessage(input: {
  sessionId: string;
  senderId: string;
  senderName: string;
  content: string;
}): Promise<HelpMessageUI> {
  const contentTrimmed = input.content.trim();
  if (!contentTrimmed) throw new Error("Message cannot be empty");
  if (contentTrimmed.length > 2000) throw new Error("Message too long");

  const { data, error } = await supabase
    .from("help_messages")
    .insert({
      session_id: input.sessionId,
      sender_id: input.senderId,
      content: contentTrimmed,
    })
    .select("id, session_id, sender_id, content, created_at, read_at")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    session_id: data.session_id,
    sender_id: data.sender_id,
    sender_name: input.senderName,
    content: data.content,
    created_at: data.created_at,
    read_at: data.read_at,
    is_read: !!data.read_at,
  } as HelpMessageUI;
}

/** Mark incoming help messages as read via a SECURITY DEFINER RPC. */
export async function markHelpMessagesRead(sessionId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_help_messages_read", { p_session_id: sessionId });
  if (error) throw error;
}
