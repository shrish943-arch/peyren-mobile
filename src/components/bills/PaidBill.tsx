import React from "react";
import { Share, Text, View } from "react-native";
import { Share as ShareIcon } from "lucide-react-native";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { useAppState } from "@/lib/app-state";
import { inr, formatDate } from "@/lib/format";
import type { Bill } from "@/data/types";
import type { Building, Flat, Tenant } from "@/data/types";

interface PaidBillProps {
  open: boolean;
  onClose: () => void;
  bill: Bill;
  buildingName: string;
  flatNumber: string;
  tenantName: string;
}

export function PaidBill({
  open,
  onClose,
  bill,
  buildingName,
  flatNumber,
  tenantName,
}: PaidBillProps) {
  const { colors } = useAppState();

  if (!bill) return null;

  const shareText = `Paid bill\nBuilding: ${buildingName}\nFlat: ${flatNumber}\nTenant: ${tenantName}\nMonth: ${bill.month}\nRent: ${inr(bill.rent_amount)}\nElectricity: ${inr(bill.electricity_charge)}\nTotal: ${inr(bill.total_amount)}\nPayment date: ${formatDate(bill.paid_at ?? bill.created_at)}\nMethod: ${bill.payment_method === "razorpay" ? "Online" : "Cash / manual"}`;

  return (
    <ClaySheet
      open={open}
      onClose={onClose}
      title="Paid bill"
      subtitle={`Bill · ${bill.month}`}
    >
      <View style={{ gap: 14 }}>
        <SheetRow label="Building" value={buildingName} />
        <SheetRow label="Flat" value={flatNumber} />
        <SheetRow label="Tenant" value={tenantName} />
        <SheetRow label="Month" value={bill.month} />
        <SheetRow label="Rent" value={inr(bill.rent_amount)} />
        <SheetRow label="Electricity" value={inr(bill.electricity_charge)} />
        <SheetRow label="Total" value={inr(bill.total_amount)} />
        <SheetRow label="Payment date" value={formatDate(bill.paid_at ?? bill.created_at)} />
        <SheetRow label="Method" value={bill.payment_method === "razorpay" ? "Online" : "Cash / manual"} />
        <View style={{ marginTop: 12 }}>
          <ClayButton variant="primary" size="lg" onPress={() => Share.share({ message: shareText })}>
            <ShareIcon size={16} color={colors.primaryForeground} />
            <BtnLabel color={colors.primaryForeground}>Share</BtnLabel>
          </ClayButton>
        </View>
      </View>
    </ClaySheet>
  );
}
