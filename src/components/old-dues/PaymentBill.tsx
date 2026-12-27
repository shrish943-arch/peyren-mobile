import React from "react";
import { Share, Text, View } from "react-native";
import { Share as ShareIcon } from "lucide-react-native";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { useAppState } from "@/lib/app-state";
import { inr, formatDate } from "@/lib/format";
import type { OldDuePayment, OldDueWithPayments } from "@/data/types";

interface PaymentBillProps {
  open: boolean;
  onClose: () => void;
  payment: OldDuePayment;
  due: OldDueWithPayments;
  buildingName: string;
  flatNumber: string;
  tenantName: string;
}

export function PaymentBill({
  open,
  onClose,
  payment,
  due,
  buildingName,
  flatNumber,
  tenantName,
}: PaymentBillProps) {
  const { colors } = useAppState();

  if (!payment || !due) return null;

  const shareText = `Payment bill OD-${payment.receipt_no ?? payment.id}\nPayment date: ${formatDate(payment.paid_on ?? payment.created_at)}\nBuilding: ${buildingName}\nFlat: ${flatNumber}\nTenant: ${tenantName}\nDue: ${due.description}\nOriginal amount: ${inr(due.amount)}\nAmount received: ${inr(payment.amount)}\nOutstanding: ${inr(payment.balance_after ?? 0)}`;

  return (
    <ClaySheet
      open={open}
      onClose={onClose}
      title="Payment bill"
      subtitle={`Payment bill OD-${payment.receipt_no ?? payment.id}`}
    >
      <View style={{ gap: 14 }}>
        <SheetRow label="Payment bill number" value={`OD-${payment.receipt_no ?? payment.id}`} />
        <SheetRow label="Payment date" value={formatDate(payment.paid_on ?? payment.created_at)} />
        <SheetRow label="Building" value={buildingName} />
        <SheetRow label="Flat" value={flatNumber} />
        <SheetRow label="Tenant" value={tenantName} />
        <SheetRow label="Due description" value={due.description} />
        <SheetRow label="Original amount" value={inr(due.amount)} />
        <SheetRow label="Amount received" value={inr(payment.amount)} />
        <SheetRow label="Outstanding" value={inr(payment.balance_after ?? 0)} />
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
