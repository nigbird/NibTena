import { prisma } from '@/lib/prisma';

/**
 * Counters in the RateLimit table. Each call is one SQL statement, so requests
 * sent in parallel are counted one after another and cannot slip past a limit
 * that a separate read and write would let them through.
 *
 * Count an attempt *before* doing the work it protects (checking a password or
 * a code), then clear or refund it when the attempt turns out to be legitimate.
 */

type CounterRow = { attempts: number; lockedUntil: Date | null };

/**
 * Counts one attempt towards a lockout. The attempt that reaches `max` is still
 * allowed but starts the lock; later ones are refused until it ends. Failures
 * are forgotten once `windowMinutes` have passed since the first. If the window
 * outlasts the lock, each attempt after the lock starts a new one.
 */
export async function consumeLockoutAttempt(
  key: string,
  type: string,
  { max, windowMinutes, lockMinutes }: { max: number; windowMinutes: number; lockMinutes: number },
): Promise<{ allowed: boolean; lockedUntil: Date | null }> {
  const rows = await prisma.$queryRaw<CounterRow[]>`
    INSERT INTO "RateLimit" AS r ("key", "type", "attempts", "firstAttemptAt", "lockedUntil", "updatedAt")
    VALUES (${key}, ${type}, 1, timezone('UTC', now()),
            CASE WHEN ${max}::int <= 1 THEN timezone('UTC', now()) + make_interval(mins => ${lockMinutes}::int) END,
            timezone('UTC', now()))
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE
        WHEN r."lockedUntil" > timezone('UTC', now()) THEN GREATEST(r."attempts", ${max}::int) + 1
        WHEN r."firstAttemptAt" IS NULL
          OR r."firstAttemptAt" <= timezone('UTC', now()) - make_interval(mins => ${windowMinutes}::int) THEN 1
        ELSE LEAST(r."attempts" + 1, ${max}::int)
      END,
      "firstAttemptAt" = CASE
        WHEN r."lockedUntil" > timezone('UTC', now()) THEN r."firstAttemptAt"
        WHEN r."firstAttemptAt" IS NULL
          OR r."firstAttemptAt" <= timezone('UTC', now()) - make_interval(mins => ${windowMinutes}::int) THEN timezone('UTC', now())
        ELSE r."firstAttemptAt"
      END,
      "lockedUntil" = CASE
        WHEN r."lockedUntil" > timezone('UTC', now()) THEN r."lockedUntil"
        WHEN ${max}::int <= 1 THEN timezone('UTC', now()) + make_interval(mins => ${lockMinutes}::int)
        WHEN r."firstAttemptAt" IS NULL
          OR r."firstAttemptAt" <= timezone('UTC', now()) - make_interval(mins => ${windowMinutes}::int) THEN NULL
        WHEN r."attempts" + 1 >= ${max}::int THEN timezone('UTC', now()) + make_interval(mins => ${lockMinutes}::int)
        ELSE NULL
      END,
      "updatedAt" = timezone('UTC', now())
    RETURNING r."attempts", r."lockedUntil"`;

  const { attempts, lockedUntil } = rows[0];
  return { allowed: attempts <= max, lockedUntil };
}

/** Counts one use towards a limit of `max` per `windowMinutes` and reports whether it is within it. */
export async function consumeWindowedLimit(
  key: string,
  type: string,
  max: number,
  windowMinutes: number,
): Promise<boolean> {
  const rows = await prisma.$queryRaw<CounterRow[]>`
    INSERT INTO "RateLimit" AS r ("key", "type", "attempts", "firstAttemptAt", "updatedAt")
    VALUES (${key}, ${type}, 1, timezone('UTC', now()), timezone('UTC', now()))
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE
        WHEN r."firstAttemptAt" IS NULL
          OR r."firstAttemptAt" <= timezone('UTC', now()) - make_interval(mins => ${windowMinutes}::int) THEN 1
        ELSE r."attempts" + 1
      END,
      "firstAttemptAt" = CASE
        WHEN r."firstAttemptAt" IS NULL
          OR r."firstAttemptAt" <= timezone('UTC', now()) - make_interval(mins => ${windowMinutes}::int) THEN timezone('UTC', now())
        ELSE r."firstAttemptAt"
      END,
      "lockedUntil" = NULL,
      "updatedAt" = timezone('UTC', now())
    RETURNING r."attempts", r."lockedUntil"`;

  return rows[0].attempts <= max;
}

/** Forgets every attempt counted against `key`. */
export async function clearAttempts(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/**
 * Takes back one attempt that turned out to be legitimate, for keys many
 * people share (an office IP address), so that successful sign-ins never add up to a lock.
 */
export async function refundAttempt(key: string, max: number): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "RateLimit"
    SET "attempts" = GREATEST("attempts" - 1, 0),
        "lockedUntil" = CASE WHEN "attempts" <= ${max}::int THEN NULL ELSE "lockedUntil" END,
        "updatedAt" = timezone('UTC', now())
    WHERE "key" = ${key}`;
}
