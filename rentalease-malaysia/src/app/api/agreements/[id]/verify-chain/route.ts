// GET /api/agreements/[id]/verify-chain
// Recomputes the SHA-256 hash of rawContent and verifies it against the
// Ethereum Sepolia transaction payload (if anchored).
import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { verifyAgreementOnSepolia } from '@/lib/blockchain';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const agreement = await prisma.agreement.findFirst({
    where: {
      id,
      ...(isAdmin
        ? {}
        : {
            tenancy: {
              OR: [
                { room: { property: { landlordId: session.user.id } } },
                { tenantId: session.user.id },
                { authorizedSignatoryUserId: session.user.id },
              ],
            },
          }),
    },
    select: {
      id: true,
      rawContent: true,
      contentHash: true,
      txHash: true,
      status: true,
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  const recomputedHash = createHash('sha256')
    .update(agreement.rawContent, 'utf8')
    .digest('hex');

  const storedHash = agreement.contentHash ?? null;
  const dbIntegrityValid =
    storedHash !== null && storedHash.toLowerCase() === recomputedHash.toLowerCase();

  let chain:
    | { status: 'NOT_ANCHORED'; message: string; txHash: null; etherscanUrl: null; blockNumber: null; blockTimestamp: null; onChainHash: null; signerMatchesPlatform: null }
    | Awaited<ReturnType<typeof verifyAgreementOnSepolia>>;

  if (!agreement.txHash || !storedHash) {
    chain = {
      status: 'NOT_ANCHORED',
      txHash: null,
      etherscanUrl: null,
      blockNumber: null,
      blockTimestamp: null,
      onChainHash: null,
      signerMatchesPlatform: null,
      message: 'This agreement has not been anchored to Ethereum Sepolia yet.',
    };
  } else {
    chain = await verifyAgreementOnSepolia(agreement.txHash, storedHash);
  }

  return NextResponse.json(
    {
      agreementId: agreement.id,
      dbIntegrityValid,
      storedHash,
      recomputedHash,
      chain,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    },
  );
}
