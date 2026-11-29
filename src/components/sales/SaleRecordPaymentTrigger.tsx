'use client';

import React, { useState } from 'react';
import { Receipt } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RecordCustomerPaymentModal } from '@/components/customers/RecordCustomerPaymentModal';

interface SaleRecordPaymentTriggerProps {
  custNo: string;
  custName: string;
  transNo: string;
  salesDate: string;
  saleTotal: number;
  paidAmount: number;
  remainingBalance: number;
  defaultOrNo?: string;
}

export function SaleRecordPaymentTrigger({
  custNo,
  custName,
  transNo,
  salesDate,
  saleTotal,
  paidAmount,
  remainingBalance,
  defaultOrNo,
}: SaleRecordPaymentTriggerProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="primary"
        size="sm"
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1.5 text-xs"
      >
        <Receipt className="h-3.5 w-3.5" />
        <span>Record Payment</span>
      </Button>

      <RecordCustomerPaymentModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        custNo={custNo}
        custName={custName}
        defaultOrNo={defaultOrNo}
        eligibleTransactions={[
          {
            transNo,
            salesDate,
            saleTotal,
            paidAmount,
            remainingBalance,
          },
        ]}
      />
    </>
  );
}
