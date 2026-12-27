// Pure domain helpers for Maintenance & Repair tickets linked to AgreementPreferences (Step 4).

export const MAINTENANCE_CATEGORIES = [
  'PLUMBING',
  'ELECTRICAL',
  'APPLIANCE',
  'STRUCTURAL',
  'AIRCON',
  'PEST_CONTROL',
  'MINOR_REPAIR',
  'OTHER',
] as const;

export type MaintenanceCategoryValue = (typeof MAINTENANCE_CATEGORIES)[number];

export const MAINTENANCE_PRIORITIES = ['LOW', 'NORMAL', 'URGENT'] as const;
export type MaintenancePriorityValue = (typeof MAINTENANCE_PRIORITIES)[number];

export const MAINTENANCE_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
  'REJECTED',
] as const;
export type MaintenanceStatusValue = (typeof MAINTENANCE_STATUSES)[number];

export const MAINTENANCE_CATEGORY_LABELS: Record<MaintenanceCategoryValue, string> = {
  PLUMBING: 'Plumbing',
  ELECTRICAL: 'Electrical',
  APPLIANCE: 'Appliance (Landlord-Provided)',
  STRUCTURAL: 'Structural',
  AIRCON: 'Air-Conditioning',
  PEST_CONTROL: 'Pest Control',
  MINOR_REPAIR: 'Minor Repair',
  OTHER: 'Other',
};

export const MAINTENANCE_PRIORITY_LABELS: Record<MaintenancePriorityValue, string> = {
  LOW: 'Low',
  NORMAL: 'Normal',
  URGENT: 'Urgent',
};

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatusValue, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  REJECTED: 'Rejected',
};

export interface MaintenancePreferencesInput {
  minorRepairThreshold?: number | { toString(): string } | null;
  minorRepairResponsible?: string | null;
  plumbingResponsible?: string | null;
  electricalResponsible?: string | null;
  applianceResponsible?: string | null;
  structuralResponsible?: string | null;
  acServicing?: string | null;
  pestControl?: string | null;
  urgentResponseTime?: string | null;
}

const RESPONSIBLE_CODE_LABELS: Record<string, string> = {
  TENANT: 'Tenant pays',
  LANDLORD: 'Landlord pays',
  SPLIT: 'Split equally (50/50)',
  DEPENDS: 'Depends on cause',
  LANDLORD_HANDLES_PAYS: 'Landlord arranges & pays',
  LANDLORD_HANDLES_TENANT_PAYS: 'Landlord arranges, tenant pays',
};

export function resolveMaintenanceResponsibility(
  category: MaintenanceCategoryValue,
  prefs: MaintenancePreferencesInput | null | undefined,
): { code: string; label: string; thresholdNote: string | null } {
  if (!prefs) {
    return {
      code: 'DEPENDS',
      label: 'Per tenancy agreement (review required)',
      thresholdNote: null,
    };
  }

  const threshold =
    prefs.minorRepairThreshold !== null && prefs.minorRepairThreshold !== undefined
      ? Number(prefs.minorRepairThreshold)
      : null;
  const thresholdNote =
    threshold !== null && Number.isFinite(threshold) && threshold > 0
      ? `Minor repair threshold: RM ${threshold.toFixed(2)}`
      : null;

  let code: string | null | undefined;
  switch (category) {
    case 'PLUMBING':
      code = prefs.plumbingResponsible;
      break;
    case 'ELECTRICAL':
      code = prefs.electricalResponsible;
      break;
    case 'APPLIANCE':
      code = prefs.applianceResponsible;
      break;
    case 'STRUCTURAL':
      code = prefs.structuralResponsible;
      break;
    case 'MINOR_REPAIR':
      code = prefs.minorRepairResponsible;
      break;
    case 'AIRCON':
      code = prefs.acServicing;
      break;
    case 'PEST_CONTROL':
      code = prefs.pestControl;
      break;
    case 'OTHER':
    default:
      code = 'DEPENDS';
      break;
  }

  const normalized = (code ?? 'DEPENDS').toUpperCase();
  const label = RESPONSIBLE_CODE_LABELS[normalized] ?? 'Depends on cause';
  return {
    code: normalized,
    label,
    thresholdNote:
      category === 'MINOR_REPAIR' || category === 'PLUMBING' || category === 'ELECTRICAL' || category === 'APPLIANCE'
        ? thresholdNote
        : null,
  };
}

const URGENT_HOURS_MAP: Record<string, number> = {
  '24H': 24,
  '48H': 48,
  '72H': 72,
  '7D': 168,
};

export function computeMaintenanceSlaDueAt(
  priority: MaintenancePriorityValue,
  urgentResponseTime: string | null | undefined,
  createdAt: Date = new Date(),
): Date {
  let hours: number;
  if (priority === 'URGENT') {
    hours = URGENT_HOURS_MAP[(urgentResponseTime ?? '').toUpperCase()] ?? 48;
  } else if (priority === 'NORMAL') {
    hours = 7 * 24;
  } else {
    hours = 14 * 24;
  }
  return new Date(createdAt.getTime() + hours * 60 * 60 * 1000);
}

export function isMaintenanceSlaBreached(
  status: string,
  slaDueAt: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!slaDueAt) return false;
  if (status !== 'OPEN' && status !== 'IN_PROGRESS') return false;
  const due = slaDueAt instanceof Date ? slaDueAt : new Date(slaDueAt);
  if (Number.isNaN(due.getTime())) return false;
  return now.getTime() > due.getTime();
}

const LANDLORD_TRANSITIONS: Record<MaintenanceStatusValue, readonly MaintenanceStatusValue[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED', 'REJECTED'],
  IN_PROGRESS: ['RESOLVED', 'REJECTED', 'OPEN'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
  REJECTED: [],
};

const TENANT_TRANSITIONS: Record<MaintenanceStatusValue, readonly MaintenanceStatusValue[]> = {
  OPEN: ['CLOSED'],
  IN_PROGRESS: [],
  RESOLVED: ['CLOSED', 'OPEN'],
  CLOSED: [],
  REJECTED: [],
};

export function canTransitionMaintenanceStatus(input: {
  from: MaintenanceStatusValue;
  to: MaintenanceStatusValue;
  actorRole: 'LANDLORD' | 'TENANT';
}): boolean {
  if (input.from === input.to) return true;
  const map = input.actorRole === 'LANDLORD' ? LANDLORD_TRANSITIONS : TENANT_TRANSITIONS;
  return map[input.from].includes(input.to);
}
