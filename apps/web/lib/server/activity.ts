import "server-only";
import { and, asc, desc, eq, lt, or } from "drizzle-orm";
import type { ActivityPage, ChainCheck } from "@packages/shared/activity";
import { ACTIVITY_PAGE } from "@packages/shared/activity";
import { auditLogs, users } from "@packages/shared/db/schema";
import { requireRole, runCommand, type CommandResult } from "@/lib/server/commands";
import { auditHash } from "@/lib/server/write";

/** The audit log as a feed, and the hash-chain check (wiki/decisoes/0006: every member sees everything). */

export async function listActivity(userId: string, walletId: string, before: Date | null, beforeId?: string): Promise<CommandResult<ActivityPage>> {
  return runCommand(async (tx) => {
    await requireRole(tx, walletId, userId, "view");
    const rows = await tx
      .select({ log: auditLogs, actorName: users.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(and(eq(auditLogs.walletId, walletId), before ? or(lt(auditLogs.recordedAt, before), beforeId ? and(eq(auditLogs.recordedAt, before), lt(auditLogs.id, beforeId)) : undefined) : undefined))
      .orderBy(desc(auditLogs.recordedAt), desc(auditLogs.id))
      .limit(ACTIVITY_PAGE + 1);
    const page = rows.slice(0, ACTIVITY_PAGE);
    return {
      entries: page.map(({ log, actorName }) => ({
        id: log.id,
        action: log.action,
        entity: log.entity,
        entityId: log.entityId,
        changes: log.changes ?? null,
        actorName,
        source: log.source,
        recordedAt: log.recordedAt.toISOString(),
      })),
      nextBefore: rows.length > ACTIVITY_PAGE ? `${page[page.length - 1].log.recordedAt.toISOString()}|${page[page.length - 1].log.id}` : null,
    };
  });
}

/** Recomputes every hash of the wallet's chain, oldest first (OWNER, ADMIN). */
export async function checkChain(userId: string, walletId: string): Promise<CommandResult<ChainCheck>> {
  return runCommand(async (tx) => {
    await requireRole(tx, walletId, userId, "editWallet");
    const rows = await tx
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.walletId, walletId))
      .orderBy(asc(auditLogs.recordedAt), asc(auditLogs.id));
    let previous: string | null = null;
    for (const row of rows) {
      const entry = {
        id: row.id,
        walletId: row.walletId,
        actorUserId: row.actorUserId,
        deviceId: row.deviceId,
        source: row.source,
        sourceRefId: row.sourceRefId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        changes: row.changes,
        occurredAt: row.occurredAt,
        recordedAt: row.recordedAt,
        mutationId: row.mutationId,
        correlationId: row.correlationId,
      };
      const { sourceRefId, ...legacyEntry } = entry;
      // Older chains predate source_ref_id; accept that shape only for a null reference.
      const matches = row.hash === auditHash(previous, entry) ||
        (sourceRefId === null && row.hash === auditHash(previous, legacyEntry));
      if (row.prevHash !== previous || !matches) return { valid: false, entries: rows.length, brokenAt: row.id };
      previous = row.hash;
    }
    return { valid: true, entries: rows.length, brokenAt: null };
  });
}
