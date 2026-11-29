import React from 'react';
import { redirect } from 'next/navigation';
import { getCustomersPageData, getCustomerDetailData } from '@/lib/data/customers';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccess } from '@/lib/permissions';
import { CustomersMainView } from '@/components/customers/CustomersMainView';

export const dynamic = 'force-dynamic';

interface CustomersPageProps {
  searchParams?: Promise<{ custNo?: string }>;
}

export default async function CustomersPage({ searchParams }: CustomersPageProps) {
  const [user, resolvedSearchParams] = await Promise.all([
    getCurrentUser(),
    searchParams ? searchParams : Promise.resolve({} as { custNo?: string }),
  ]);

  if (!user) {
    redirect('/login');
  }

  // Route Guard: verify role/rights permission (A5)
  if (!canAccess(user.role, 'customer', user.rights || [])) {
    redirect('/?denied=1');
  }

  const userRole = user?.role || 'user';
  const requestedCustNo = resolvedSearchParams?.custNo?.trim() || '';

  const [pageData, initialCustomerDetail] = await Promise.all([
    getCustomersPageData(),
    requestedCustNo ? getCustomerDetailData(requestedCustNo) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <CustomersMainView
        initialCustomers={pageData.customers}
        metrics={pageData.metrics}
        recentAudits={pageData.recentAudits}
        initialCustomerDetail={initialCustomerDetail}
        userRole={userRole}
        userRights={user?.rights || []}
      />
    </div>
  );
}
