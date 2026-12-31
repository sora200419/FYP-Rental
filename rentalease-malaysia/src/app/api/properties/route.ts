import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { createNotification } from '@/lib/notifications';
import { propertySchema } from '@/lib/propertySchema';


export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  // KYC gate — landlord must be verified before listing properties
  const currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isVerified: true },
  });
  if (!currentUser?.isVerified) {
    return NextResponse.json(
      { error: 'Your account must be verified before you can list properties. Please wait for admin approval of your identity documents.' },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const data = propertySchema.parse(body);

    const property = await prisma.property.create({
      data: {
        ...data,
        landlordId: session.user.id,
      },
      select: {
        id: true,
        address: true,
        city: true,
        type: true,
      },
    });

    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN' },
      select: { id: true },
    });
    await Promise.all(
      admins.map((admin) =>
        createNotification(
          admin.id,
          'PROPERTY_SUBMITTED',
          'New property submitted',
          `A new property at "${property.address}" has been submitted for verification.`,
          '/dashboard/admin/properties',
        ),
      ),
    );

    return NextResponse.json(
      { message: 'Property created successfully', property },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: 'Invalid input', details: error.issues },
        { status: 400 },
      );
    console.error('Create property error:', error);
    return NextResponse.json(
      { error: 'Failed to create property' },
      { status: 500 },
    );
  }
}
