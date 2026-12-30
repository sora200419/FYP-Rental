export type TenantTenancyAccessLevel =
  | 'PRIMARY_TENANT'
  | 'AUTHORIZED_SIGNATORY'
  | 'CORPORATE_OCCUPANT'
  | 'NONE';

export function canManageCorporateOccupants(input: {
  actorRole: 'LANDLORD' | 'TENANT' | 'ADMIN';
  isAuthorizedSignatory: boolean;
}): boolean {
  return input.actorRole === 'LANDLORD' || input.isAuthorizedSignatory;
}

export function canLegallySignCorporateAgreement(input: {
  leasePartyType: 'INDIVIDUAL' | 'CORPORATE';
  isAuthorizedSignatory: boolean;
}): boolean {
  if (input.leasePartyType === 'INDIVIDUAL') {
    return true;
  }

  return input.isAuthorizedSignatory;
}

/** Prisma where clause matching corporate tenancies where the user is an actively LINKED occupant. */
export function linkedCorporateOccupantWhere(userId: string) {
  return {
    leasePartyType: 'CORPORATE' as const,
    corporateOccupants: {
      some: {
        linkedUserId: userId,
        status: 'LINKED' as const,
      },
    },
  };
}

/** Prisma where clause matching any tenancy a tenant user can read (primary, signatory, or linked occupant). */
export function tenantReadableTenancyWhere(userId: string) {
  return {
    OR: [
      { tenantId: userId },
      { authorizedSignatoryUserId: userId },
      linkedCorporateOccupantWhere(userId),
    ],
  };
}

/** Resolves a tenant user's effective access level on a tenancy. */
export function resolveTenantTenancyAccess(
  tenancy: {
    tenantId: string;
    authorizedSignatoryUserId?: string | null;
    leasePartyType?: string | null;
    corporateOccupants?: Array<{ linkedUserId: string | null; status: string }>;
  },
  userId: string,
): TenantTenancyAccessLevel {
  if (tenancy.leasePartyType === 'CORPORATE') {
    if (tenancy.authorizedSignatoryUserId === userId || tenancy.tenantId === userId) {
      return 'AUTHORIZED_SIGNATORY';
    }
    const isLinkedOccupant = (tenancy.corporateOccupants ?? []).some(
      (occ) => occ.linkedUserId === userId && occ.status === 'LINKED',
    );
    return isLinkedOccupant ? 'CORPORATE_OCCUPANT' : 'NONE';
  }

  if (tenancy.tenantId === userId) {
    return 'PRIMARY_TENANT';
  }

  return 'NONE';
}
