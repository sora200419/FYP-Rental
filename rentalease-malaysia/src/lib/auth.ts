import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { prisma } from './prisma';
import bcrypt from 'bcryptjs';
import { loginRateLimit, loginEmailRateLimit, enforceLimit } from './ratelimit';
import { normalizeEmail } from './emailAddress';
import { toLanguage } from './i18n';
import { extractClientIp } from './requestIp';

// Single generic message for both "no such user" and "wrong password". Returning
// distinct messages would let attackers enumerate which emails are registered
// on the platform — that's both a privacy issue (PDPA 2010) and a kickstart
// for credential stuffing.
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        // Make sure email and password are provided
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email and password are required');
        }

        const normalisedEmail = normalizeEmail(credentials.email);

        // Rate limit: 5 attempts per (email, IP) tuple per 15 minutes, plus a
        // secondary per-email cap (20/15m) to blunt distributed brute force.
        const ip = extractClientIp(req?.headers ?? {}) ?? 'unknown';
        const limitKey = `${normalisedEmail}:${ip}`;
        const rateLimitMsg = 'Too many login attempts. Please try again in 15 minutes.';
        const [ipLimit, emailLimit] = await Promise.all([
          enforceLimit(loginRateLimit, limitKey, rateLimitMsg),
          enforceLimit(loginEmailRateLimit, normalisedEmail, rateLimitMsg),
        ]);
        if (!ipLimit.allowed) {
          throw new Error(ipLimit.message);
        }
        if (!emailLimit.allowed) {
          throw new Error(emailLimit.message);
        }

        // Find the user by email
        const user = await prisma.user.findUnique({
          where: { email: normalisedEmail },
          select: {
            id: true,
            email: true,
            name: true,
            password: true,
            role: true,
            language: true,
            isSuspended: true,
            deletedAt: true,
            passwordChangedAt: true,
            emailVerifiedAt: true,
          },
        });

        // Constant-time-ish behavior: if no user, still perform a bcrypt
        // comparison against a fixed dummy hash before returning the generic
        // message. Without this an attacker can distinguish "no user" (fast
        // response) from "user exists, wrong password" (slow bcrypt response)
        // by timing — defeating the unified error message.
        if (!user) {
          await bcrypt.compare(
            credentials.password,
            '$2a$12$0000000000000000000000000000000000000000000000000000o',
          );
          throw new Error(INVALID_CREDENTIALS_MESSAGE);
        }

        // Compare the submitted password with the hashed password
        const isValidPassword = await bcrypt.compare(
          credentials.password,
          user.password,
        );

        if (!isValidPassword) {
          throw new Error(INVALID_CREDENTIALS_MESSAGE);
        }

        // Soft-deleted and suspended messages are intentionally distinct —
        // those users genuinely need different UX guidance. They are only
        // revealed after the password matches, so they cannot be used to
        // probe which emails are registered.
        if (user.deletedAt) {
          throw new Error('This account has been removed.');
        }

        if (user.isSuspended) {
          throw new Error('Your account has been suspended. Please contact support.');
        }

        if (
          process.env.REQUIRE_EMAIL_VERIFICATION === 'true' &&
          user.role !== 'ADMIN' &&
          !user.emailVerifiedAt
        ) {
          throw new Error(
            'Please verify your email address before signing in. Check your inbox or request a new verification link.',
          );
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          language: user.language ?? 'en',
          isSuspended: user.isSuspended,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session: updatedSession }) {
      if (user) {
        token.role = (user as { id: string; role: string; language: string }).role;
        token.id = user.id;
        token.language = (user as { language: string }).language ?? 'en';
        token.isSuspended = (user as { isSuspended: boolean }).isSuspended ?? false;
      } else if (token.id) {
        // Re-fetch suspension, deletion, role, name, language and passwordChangedAt
        // on every subsequent request. Throwing on suspension/deletion immediately
        // invalidates stale JWT cookies that proxy.ts alone cannot inspect.
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: {
            isSuspended: true,
            passwordChangedAt: true,
            deletedAt: true,
            language: true,
            name: true,
            role: true,
          },
        });
        if (!dbUser || dbUser.deletedAt || dbUser.isSuspended) {
          throw new Error('Session invalidated');
        }
        token.isSuspended = false;
        token.language = toLanguage(dbUser.language);
        token.name = dbUser.name;
        token.role = dbUser.role;
        // Compare at second precision since JWT `iat` is floored to whole seconds.
        if (
          dbUser.passwordChangedAt &&
          typeof token.iat === 'number' &&
          token.iat < Math.floor(dbUser.passwordChangedAt.getTime() / 1000)
        ) {
          throw new Error('Session invalidated by password change');
        }
      }
      // Only allow language updates via client session update(); name comes from DB.
      if (trigger === 'update') {
        if (updatedSession?.language) token.language = toLanguage(updatedSession.language);
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.role = token.role as string;
        session.user.id = token.id as string;
        session.user.language = (token.language as string) ?? 'en';
        session.user.isSuspended = token.isSuspended as boolean;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
  },
};
