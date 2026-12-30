export interface RedFlag {
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  clause: string;
  issue: string;
  recommendation: string;
}

export interface AgreementTimelineEvent {
  id: string;
  type: string;
  actorRole: string;
  summary: string;
  createdAt: Date | string;
}

export interface AgreementRevisionSummary {
  id: string;
  versionNumber: number;
  createdAt: Date | string;
  rawContent: string;
  plainLanguageSummary: string;
  plainLanguageSummaryMs?: string | null;
}

export interface AgreementChangeRequestSummary {
  id: string;
  category: string;
  requestedChange: string;
  reason: string;
  note?: string | null;
  status: string;
  createdAt: Date | string;
  resolvedAt?: Date | string | null;
}

export interface FinalizeChecklistBase {
  hasRawContent: boolean;
  isWizardComplete: boolean;
  unresolvedStructuredRequests: number;
  hasRequiredIdentityData: boolean;
  isFinalizableStatus: boolean;
}

export type AgreementDisplayLanguage = 'en' | 'ms';
