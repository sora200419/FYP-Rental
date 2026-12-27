import { describe, expect, it } from 'vitest';
import { calculateRentLatePenalty } from '@/lib/latePenalty';
import {
  canTransitionMaintenanceStatus,
  computeMaintenanceSlaDueAt,
  isMaintenanceSlaBreached,
  resolveMaintenanceResponsibility,
} from '@/lib/maintenance';
import { maintenancePhotoFileHref, messageAttachmentFileHref } from '@/lib/privateFiles';

describe('Route C unit helpers', () => {
  describe('calculateRentLatePenalty', () => {
    const due = new Date('2026-01-01T00:00:00.000Z');

    it('returns zero fees for PAID or WAIVED payments', () => {
      const res = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1800,
        status: 'PAID',
        gracePeriodDays: 3,
        latePenaltyType: 'FLAT',
        latePenaltyAmount: 50,
        now: new Date('2026-01-20T00:00:00.000Z'),
      });
      expect(res.rawFee).toBe(0);
      expect(res.effectiveFee).toBe(0);
      expect(res.totalPayable).toBe(1800);
    });

    it('respects grace period boundary before accruing fees', () => {
      const inGrace = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1800,
        status: 'PENDING',
        gracePeriodDays: 3,
        latePenaltyType: 'FLAT',
        latePenaltyAmount: 50,
        now: new Date('2026-01-04T02:00:00.000Z'), // 2026-01-04 MYT = day 3 past due
      });
      expect(inGrace.inGracePeriod).toBe(true);
      expect(inGrace.overdueDays).toBe(0);
      expect(inGrace.effectiveFee).toBe(0);

      const pastGrace = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1800,
        status: 'PENDING',
        gracePeriodDays: 3,
        latePenaltyType: 'FLAT',
        latePenaltyAmount: 50,
        now: new Date('2026-01-05T02:00:00.000Z'), // 2026-01-05 MYT = 1 day past grace
      });
      expect(pastGrace.inGracePeriod).toBe(false);
      expect(pastGrace.overdueDays).toBe(1);
      expect(pastGrace.effectiveFee).toBe(50);
      expect(pastGrace.totalPayable).toBe(1850);
    });

    it('supports PERCENTAGE, PER_DAY, NONE, and landlord waiver override', () => {
      const pct = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1500,
        status: 'PENDING',
        gracePeriodDays: 0,
        latePenaltyType: 'PERCENTAGE',
        latePenaltyAmount: 5,
        now: new Date('2026-01-06T02:00:00.000Z'),
      });
      expect(pct.effectiveFee).toBe(75);
      expect(pct.totalPayable).toBe(1575);

      const perDay = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1500,
        status: 'PENDING',
        gracePeriodDays: 0,
        latePenaltyType: 'PER_DAY',
        latePenaltyAmount: 10.5,
        now: new Date('2026-01-04T02:00:00.000Z'), // 3 days overdue
      });
      expect(perDay.rawFee).toBe(31.5);
      expect(perDay.effectiveFee).toBe(31.5);

      const waived = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1500,
        status: 'PENDING',
        gracePeriodDays: 0,
        latePenaltyType: 'PER_DAY',
        latePenaltyAmount: 10.5,
        lateFeeWaivedAt: new Date('2026-01-04T03:00:00.000Z'),
        now: new Date('2026-01-04T02:00:00.000Z'),
      });
      expect(waived.waived).toBe(true);
      expect(waived.rawFee).toBe(31.5);
      expect(waived.effectiveFee).toBe(0);
      expect(waived.totalPayable).toBe(1500);

      const none = calculateRentLatePenalty({
        dueDate: due,
        monthlyRent: 1500,
        status: 'PENDING',
        latePenaltyType: 'NONE',
        latePenaltyAmount: 100,
        now: new Date('2026-01-10T02:00:00.000Z'),
      });
      expect(none.rawFee).toBe(0);
      expect(none.policySummary).toBeNull();
    });
  });

  describe('maintenance helpers', () => {
    const prefs = {
      minorRepairThreshold: 200,
      minorRepairResponsible: 'TENANT',
      plumbingResponsible: 'LANDLORD',
      electricalResponsible: 'SPLIT',
      applianceResponsible: 'LANDLORD',
      structuralResponsible: 'LANDLORD',
      acServicing: 'LANDLORD_HANDLES_TENANT_PAYS',
      pestControl: 'LANDLORD_HANDLES_PAYS',
      urgentResponseTime: '24H',
    };

    it('resolves responsibility from agreement Step 4 preferences', () => {
      expect(resolveMaintenanceResponsibility('PLUMBING', prefs).code).toBe('LANDLORD');
      expect(resolveMaintenanceResponsibility('MINOR_REPAIR', prefs).thresholdNote).toBe(
        'Minor repair threshold: RM 200.00',
      );
      expect(resolveMaintenanceResponsibility('AIRCON', prefs).label).toBe(
        'Landlord arranges, tenant pays',
      );
      expect(resolveMaintenanceResponsibility('OTHER', null).code).toBe('DEPENDS');
    });

    it('computes SLA due dates and breach flags accurately', () => {
      const start = new Date('2026-01-10T00:00:00.000Z');
      const urgentDue = computeMaintenanceSlaDueAt('URGENT', '24H', start);
      expect(urgentDue.toISOString()).toBe('2026-01-11T00:00:00.000Z');

      const normalDue = computeMaintenanceSlaDueAt('NORMAL', '24H', start);
      expect(normalDue.toISOString()).toBe('2026-01-17T00:00:00.000Z');

      expect(
        isMaintenanceSlaBreached('OPEN', urgentDue, new Date('2026-01-11T01:00:00.000Z')),
      ).toBe(true);
      expect(
        isMaintenanceSlaBreached('RESOLVED', urgentDue, new Date('2026-01-12T00:00:00.000Z')),
      ).toBe(false);
    });

    it('enforces role-based maintenance status transitions', () => {
      expect(
        canTransitionMaintenanceStatus({ from: 'OPEN', to: 'IN_PROGRESS', actorRole: 'LANDLORD' }),
      ).toBe(true);
      expect(
        canTransitionMaintenanceStatus({ from: 'OPEN', to: 'IN_PROGRESS', actorRole: 'TENANT' }),
      ).toBe(false);
      expect(
        canTransitionMaintenanceStatus({ from: 'RESOLVED', to: 'CLOSED', actorRole: 'TENANT' }),
      ).toBe(true);
      expect(
        canTransitionMaintenanceStatus({ from: 'CLOSED', to: 'OPEN', actorRole: 'LANDLORD' }),
      ).toBe(false);
    });

    it('encodes private proxy URLs for maintenance photos and chat attachments', () => {
      expect(maintenancePhotoFileHref('mp 1')).toBe('/api/files/maintenance-photos/mp%201');
      expect(messageAttachmentFileHref('msg/2')).toBe('/api/files/message-attachments/msg%2F2');
    });
  });
});
