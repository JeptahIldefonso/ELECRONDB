import React from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccess } from '@/lib/permissions';
import { getReceiptDetail } from '@/lib/data/sales';
import { formatUSD, formatDate } from '@/lib/utils';
import { PrintButton } from '@/components/sales/PrintButton';
import { BRAND } from '@/lib/brand';
import { ArrowLeft, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ orNo: string }>;
}

export default async function OfficialReceiptPage({ params }: PageProps) {
  const { orNo: rawOrNo } = await params;
  const orNo = rawOrNo ? decodeURIComponent(rawOrNo).trim() : '';
  if (!orNo) notFound();

  const [user, receipt] = await Promise.all([
    getCurrentUser(),
    getReceiptDetail(orNo),
  ]);

  if (!user) redirect('/login');

  const canView =
    canAccess(user.role, 'customer', user.rights || []) ||
    canAccess(user.role, 'sales', user.rights || []);
  if (!canView) redirect('/?denied=1');

  if (!receipt) notFound();

  return (
    <div className="max-w-3xl mx-auto space-y-6 pt-2 sm:pt-4">
      <div className="print:hidden flex items-center justify-between gap-3 pb-3 border-b border-[#DDE3DE]">
        <div className="flex items-center gap-4">
          {receipt.custNo && (
            <Link
              href={`/customers?custNo=${receipt.custNo}`}
              className="inline-flex items-center gap-1.5 text-xs text-[#52615B] hover:text-[#17231F] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Customer Ledger</span>
            </Link>
          )}
          {receipt.transNo && (
            <Link
              href={`/sales/${receipt.transNo}`}
              className="inline-flex items-center gap-1.5 text-xs text-[#245B48] hover:underline transition-colors font-medium"
            >
              <span>Sale #{receipt.transNo}</span>
            </Link>
          )}
        </div>
        <PrintButton />
      </div>

      <div className="bg-white rounded-lg border border-[#DDE3DE] shadow-sm p-8 sm:p-10 print:border-none print:shadow-none print:p-0 text-[#17231F]">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b-2 border-[#17231F]">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold tracking-tight text-[#17231F]">
                {BRAND.name}
              </span>
              <span className="rounded bg-[#EAF2ED] border border-[#CCD5CD] px-2 py-0.5 text-[10px] font-sans font-semibold text-[#245B48]">
                OFFICIAL RECEIPT
              </span>
            </div>
            <p className="text-xs text-[#52615B] mt-1">
              Sales and Payments Monitoring System
            </p>
            <p className="text-xs text-[#7A8781]">Metro Manila, Philippines</p>
          </div>

          <div className="text-left sm:text-right">
            <h1 className="font-editorial italic text-2xl sm:text-3xl font-normal text-text tracking-tight flex items-center sm:justify-end gap-2">
              <Receipt className="h-5 w-5 text-[#245B48]" />
              <span>OR #{receipt.orNo}</span>
            </h1>
            <div className="mt-1 text-xs text-[#52615B]">
              <span>Payment Date: </span>
              <span className="font-semibold text-[#17231F]">
                {formatDate(receipt.payDate)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-b border-[#DDE3DE] text-xs">
          <div>
            <span className="text-[#7A8781] block mb-1 font-medium">Received From</span>
            <div className="font-bold text-sm text-[#17231F]">
              {receipt.custName || 'Customer'}
            </div>
            <div className="text-xs text-[#52615B] mt-0.5 font-mono">
              Customer #{receipt.custNo}
            </div>
            <div className="text-xs text-[#52615B] mt-1 leading-relaxed">
              {receipt.custAddress}
            </div>
            <div className="mt-1.5">
              <Badge variant="outline" className="font-mono text-[10px] border-[#DDE3DE] text-[#52615B]">
                Terms: {receipt.payTerms}
              </Badge>
            </div>
          </div>

          <div className="sm:text-right">
            <span className="text-[#7A8781] block mb-1 font-medium">Applied To Transaction</span>
            <div className="font-bold font-mono text-sm text-[#17231F]">
              #{receipt.transNo}
            </div>
            <div className="text-xs text-[#52615B] mt-0.5">
              Sale Date: {formatDate(receipt.salesDate)}
            </div>
          </div>
        </div>

        <div className="py-6 space-y-3">
          <div className="rounded-lg border border-[#DDE3DE] bg-[#FAFBFA] p-5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#52615B]">
                Amount Received
              </div>
              <div className="text-xs text-[#52615B] mt-0.5">
                Recorded Official Receipt ({receipt.orNo})
              </div>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-[#245B48]">
              {formatUSD(receipt.amount)}
            </div>
          </div>

          <div className="rounded-md border border-[#DDE3DE] p-4 space-y-2 text-xs">
            <div className="flex justify-between text-[#52615B]">
              <span>Transaction Total ({receipt.transNo})</span>
              <span className="font-mono font-medium text-[#17231F]">
                {formatUSD(receipt.saleTotal)}
              </span>
            </div>
            <div className="flex justify-between text-[#52615B]">
              <span>Total Paid Across All Receipts</span>
              <span className="font-mono font-medium text-[#245B48]">
                {formatUSD(receipt.totalPaidOnSale)}
              </span>
            </div>
            <div className="flex justify-between font-semibold pt-2 border-t border-[#E9EDEA] text-[#17231F]">
              <span>Remaining Transaction Balance</span>
              <span className="font-mono">
                {formatUSD(receipt.remainingBalance)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
