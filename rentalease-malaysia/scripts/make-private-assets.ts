/**
 * One-off: converts KYC images, signed agreement scans, and payment/deposit/
 * refund slips uploaded before the switch to private storage from public
 * Cloudinary assets to `authenticated` ones, and updates the stored URLs.
 * Safe to run more than once — assets that are already private are skipped.
 *
 *   npx tsx scripts/make-private-assets.ts
 *
 * Needs DATABASE_URL and the CLOUDINARY_* variables of the target environment.
 */
import { PrismaClient } from '@prisma/client';
import { isPrivateAssetUrl, makeAssetPrivate } from '../src/lib/cloudinary';

const prisma = new PrismaClient();

async function convert(url: string, publicId: string): Promise<string | null> {
  if (isPrivateAssetUrl(url)) return null;
  const resourceType = url.includes('/raw/') ? 'raw' : 'image';
  try {
    const result = await makeAssetPrivate(publicId, resourceType);
    return result.url;
  } catch (error) {
    console.error(`  ! ${publicId} (${resourceType}):`, error instanceof Error ? error.message : error);
    return null;
  }
}

async function main() {
  let converted = 0;

  const submissions = await prisma.kycSubmission.findMany();
  console.log(`KYC submissions: ${submissions.length}`);
  for (const s of submissions) {
    const front = await convert(s.icFrontUrl, s.icFrontPublicId);
    const back = await convert(s.icBackUrl, s.icBackPublicId);
    const selfie = await convert(s.selfieUrl, s.selfiePublicId);
    if (front || back || selfie) {
      await prisma.kycSubmission.update({
        where: { id: s.id },
        data: {
          ...(front ? { icFrontUrl: front } : {}),
          ...(back ? { icBackUrl: back } : {}),
          ...(selfie ? { selfieUrl: selfie } : {}),
        },
      });
      converted += [front, back, selfie].filter(Boolean).length;
    }
  }

  const signatureProofs = await prisma.agreementSignatureProof.findMany();
  console.log(`Signature proofs: ${signatureProofs.length}`);
  for (const p of signatureProofs) {
    const url = await convert(p.fileUrl, p.publicId);
    if (url) {
      await prisma.agreementSignatureProof.update({ where: { id: p.id }, data: { fileUrl: url } });
      converted += 1;
    }
  }

  const paymentProofs = await prisma.paymentProof.findMany();
  console.log(`Payment proofs: ${paymentProofs.length}`);
  for (const p of paymentProofs) {
    const url = await convert(p.imageUrl, p.publicId);
    if (url) {
      await prisma.paymentProof.update({ where: { id: p.id }, data: { imageUrl: url } });
      converted += 1;
    }
  }

  const depositProofs = await prisma.depositProof.findMany();
  console.log(`Deposit proofs: ${depositProofs.length}`);
  for (const p of depositProofs) {
    const url = await convert(p.imageUrl, p.publicId);
    if (url) {
      await prisma.depositProof.update({ where: { id: p.id }, data: { imageUrl: url } });
      converted += 1;
    }
  }

  const depositRefunds = await prisma.depositRefund.findMany({
    where: {
      paidProofUrl: { not: null },
      paidProofPublicId: { not: null },
    },
    select: { id: true, paidProofUrl: true, paidProofPublicId: true },
  });
  console.log(`Deposit refunds with proof: ${depositRefunds.length}`);
  for (const r of depositRefunds) {
    if (!r.paidProofUrl || !r.paidProofPublicId) continue;
    const url = await convert(r.paidProofUrl, r.paidProofPublicId);
    if (url) {
      await prisma.depositRefund.update({ where: { id: r.id }, data: { paidProofUrl: url } });
      converted += 1;
    }
  }

  const conditionPhotos = await prisma.conditionPhoto.findMany({
    select: { id: true, imageUrl: true, publicId: true },
  });
  console.log(`Condition photos: ${conditionPhotos.length}`);
  for (const photo of conditionPhotos) {
    const url = await convert(photo.imageUrl, photo.publicId);
    if (url) {
      await prisma.conditionPhoto.update({ where: { id: photo.id }, data: { imageUrl: url } });
      converted += 1;
    }
  }

  console.log(`Done. Converted ${converted} file(s) to private.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
