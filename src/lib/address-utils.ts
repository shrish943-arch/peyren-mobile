import type { Building } from "@/data/types";

export function formatBuildingAddressInline(
  b: Pick<Building, "address_line1" | "address_line2" | "city" | "state" | "postal_code" | "country">,
) {
  return [b.address_line1, b.address_line2, b.city, b.state, b.postal_code, b.country]
    .filter(Boolean)
    .join(", ");
}

export function buildingAddressLines(
  b: Pick<Building, "address_line1" | "address_line2" | "city" | "state" | "postal_code">,
) {
  const line1 = [b.address_line1, b.address_line2].filter(Boolean).join(", ");
  const line2 = [b.city, b.state, b.postal_code].filter(Boolean).join(", ");
  return { line1, line2 };
}
