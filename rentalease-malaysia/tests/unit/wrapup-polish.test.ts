import { describe, expect, it } from 'vitest';
import { parseDocumentSections } from '@/components/ui/agreement/AgreementDocumentReader';
import {
  linkedCorporateOccupantWhere,
  resolveTenantTenancyAccess,
  tenantReadableTenancyWhere,
} from '@/lib/corporate-tenancy-access';
import { getMoveInBaselineWarning } from '@/lib/compareConditionReports';
import { getLifecycleCompletionState } from '@/lib/depositSettlementWorkflow';
import { t } from '@/lib/i18n';

describe('AgreementDocumentReader parseDocumentSections', () => {
  it('classifies titles, section headers, recitals, clauses, and metadata lines', () => {
    const sample = [
      'AI-generated draft notice',
      'RESIDENTIAL TENANCY AGREEMENT',
      'BETWEEN',
      'Alice Landlord',
      'AND',
      'Bob Tenant',
      'WHEREAS: the Landlord agrees to let.',
      'A. Property is located in Kuala Lumpur.',
      '1. RENT AND DEPOSIT',
      '1.1 Monthly rent shall be RM 2,000.',
      '(a) Paid on the 1st of each month.',
      'GENERAL PROVISIONS',
      'Standard closing paragraph.',
    ].join('\n');

    const { nodes, toc } = parseDocumentSections(sample);

    expect(toc).toEqual([
      { id: 'ds-1', title: '1. RENT AND DEPOSIT' },
      { id: 'ds-2', title: 'GENERAL PROVISIONS' },
    ]);
    expect(nodes.find((n) => n.text === 'AI-generated draft notice')?.type).toBe('meta');
    expect(nodes.find((n) => n.text === 'RESIDENTIAL TENANCY AGREEMENT')?.type).toBe('title');
    expect(nodes.find((n) => n.text === 'BETWEEN')?.type).toBe('party-label');
    expect(nodes.find((n) => n.text === 'AND')?.type).toBe('party-label');
    expect(nodes.find((n) => n.text.startsWith('WHEREAS:'))?.type).toBe('structural');
    expect(nodes.find((n) => n.text.startsWith('A. '))?.type).toBe('alpha-item');
    expect(nodes.find((n) => n.text === '1. RENT AND DEPOSIT')).toEqual({
      type: 'section-header',
      text: '1. RENT AND DEPOSIT',
      sectionId: 'ds-1',
    });
    expect(nodes.find((n) => n.text.startsWith('1.1 '))?.type).toBe('sub-clause');
    expect(nodes.find((n) => n.text.startsWith('(a) '))?.type).toBe('alpha-item');
    expect(nodes.find((n) => n.text === 'Standard closing paragraph.')?.type).toBe('para');
  });
});

describe('corporate-tenancy-access helpers', () => {
  it('builds Prisma filters restricting linked occupants to CORPORATE + LINKED rows', () => {
    expect(linkedCorporateOccupantWhere('user-occ')).toEqual({
      leasePartyType: 'CORPORATE',
      corporateOccupants: {
        some: {
          linkedUserId: 'user-occ',
          status: 'LINKED',
        },
      },
    });

    expect(tenantReadableTenancyWhere('user-occ')).toEqual({
      OR: [
        { tenantId: 'user-occ' },
        { authorizedSignatoryUserId: 'user-occ' },
        linkedCorporateOccupantWhere('user-occ'),
      ],
    });
  });

  it('resolves access levels accurately across primary, signatory, linked, removed, and non-corporate tenancies', () => {
    expect(
      resolveTenantTenancyAccess(
        {
          tenantId: 'user-primary',
          leasePartyType: 'INDIVIDUAL',
        },
        'user-primary',
      ),
    ).toBe('PRIMARY_TENANT');

    expect(
      resolveTenantTenancyAccess(
        {
          tenantId: 'user-corp-tenant',
          authorizedSignatoryUserId: 'user-signatory',
          leasePartyType: 'CORPORATE',
          corporateOccupants: [{ linkedUserId: 'user-occ', status: 'LINKED' }],
        },
        'user-signatory',
      ),
    ).toBe('AUTHORIZED_SIGNATORY');

    expect(
      resolveTenantTenancyAccess(
        {
          tenantId: 'user-corp-tenant',
          authorizedSignatoryUserId: 'user-signatory',
          leasePartyType: 'CORPORATE',
          corporateOccupants: [{ linkedUserId: 'user-occ', status: 'LINKED' }],
        },
        'user-occ',
      ),
    ).toBe('CORPORATE_OCCUPANT');

    expect(
      resolveTenantTenancyAccess(
        {
          tenantId: 'user-corp-tenant',
          authorizedSignatoryUserId: 'user-signatory',
          leasePartyType: 'CORPORATE',
          corporateOccupants: [
            { linkedUserId: 'user-removed', status: 'REMOVED' },
            { linkedUserId: null, status: 'PENDING' },
          ],
        },
        'user-removed',
      ),
    ).toBe('NONE');

    expect(
      resolveTenantTenancyAccess(
        {
          tenantId: 'user-primary',
          leasePartyType: 'INDIVIDUAL',
          corporateOccupants: [{ linkedUserId: 'user-occ', status: 'LINKED' }],
        },
        'user-occ',
      ),
    ).toBe('NONE');
  });
});

describe('bilingual workflow helper defaults and BM overrides', () => {
  it('returns English defaults and Bahasa Malaysia text for getMoveInBaselineWarning', () => {
    expect(getMoveInBaselineWarning('ACKNOWLEDGED')).toBeNull();
    expect(getMoveInBaselineWarning('DISPUTED')).toEqual({
      tone: 'danger',
      title: 'Move-in baseline is disputed',
      message:
        'Review both original move-in evidence and counter evidence before deciding deposit deductions.',
    });
    expect(getMoveInBaselineWarning('DISPUTED', 'ms')).toEqual({
      tone: 'danger',
      title: t('cond_cmp_baseline_warn_title', 'ms'),
      message: t('cond_cmp_baseline_warn_desc', 'ms'),
    });
  });

  it('returns English defaults and Bahasa Malaysia text for getLifecycleCompletionState', () => {
    expect(getLifecycleCompletionState('PENDING')).toBeNull();
    expect(getLifecycleCompletionState('PAID')).toEqual({
      title: 'Lifecycle completed',
      message:
        'Deposit refund has been marked paid. This tenancy record is complete for move-out and settlement.',
    });
    expect(getLifecycleCompletionState('PAID', 'ms')).toEqual({
      title: t('dep_lifecycle_done_title', 'ms'),
      message: t('dep_lifecycle_done_desc', 'ms'),
    });
  });
});
