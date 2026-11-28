import type { DocumentType } from "@doc-review/protocol/documents";

import type { createPostgresClient } from "./client.ts";
import {
  cancelRunningAttempts,
  getCurrentVersionFile,
  insertDocument,
  insertNextVersion,
  lockDocument,
  requeueFailedCurrentVersion,
  supersedeUnfinishedVersions,
  updateDocumentType,
} from "./queries/generated/documents_sql.ts";

// The Postgres half of an upload, a new version, a type change and a retry. Each commits a queued version in
// one transaction; enqueueing its id is the caller's best-effort second step, and the worker's
// sweeper finds the version if that step never happens.

type Sql = ReturnType<typeof createPostgresClient>;

export type QueuedVersion = { versionId: string; version: number };

type NewDocument = {
  id: string;
  type: DocumentType;
  title: string;
  fileName: string;
  pdf: Uint8Array;
};

type NewVersion = { documentId: string; fileName: string; pdf: Uint8Array };

export type TypeChangeResult =
  | { readonly outcome: "queued"; readonly queued: QueuedVersion }
  /** No such document. */
  | { readonly outcome: "not_found" }
  /** The document already has this type; nothing was written. */
  | { readonly outcome: "same_type" };

// The generated queries take bytea as a Buffer; wrapping shares the bytes without copying.
function toBuffer(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** The document and its version 1 as queued. Null, writing nothing, when the id exists. */
export async function createDocument(sql: Sql, input: NewDocument): Promise<QueuedVersion | null> {
  return sql.begin(async (tx) => {
    const document = await insertDocument(tx, {
      id: input.id,
      type: input.type,
      title: input.title,
    });
    if (document === null) return null;
    return insertQueuedVersion(tx, {
      documentId: input.id,
      fileName: input.fileName,
      pdf: input.pdf,
    });
  });
}

/**
 * The next version as queued and current, under the document's type. Older versions still queued
 * or extracting become superseded and their running attempts cancelled, so a late result cannot
 * commit. Null when the document does not exist.
 */
export async function addVersion(sql: Sql, input: NewVersion): Promise<QueuedVersion | null> {
  return sql.begin(async (tx) => {
    // The row lock orders concurrent uploads: each sees the version the previous one inserted.
    const document = await lockDocument(tx, { id: input.documentId });
    if (document === null) return null;
    return supersedeWithVersion(tx, input);
  });
}

/**
 * Re-extracts the current version's PDF under `type` as the next version, superseding exactly as
 * addVersion does, whatever the current version's status. Older versions keep the type they were
 * extracted under.
 */
export async function changeDocumentType(
  sql: Sql,
  input: { documentId: string; type: DocumentType },
): Promise<TypeChangeResult> {
  return sql.begin(async (tx): Promise<TypeChangeResult> => {
    // The same lock as addVersion, so a type change and an upload cannot both become current.
    const document = await lockDocument(tx, { id: input.documentId });
    if (document === null) return { outcome: "not_found" };
    // Set first: the version inserted next takes the document's type.
    const changed = await updateDocumentType(tx, { id: input.documentId, type: input.type });
    if (changed === null) return { outcome: "same_type" };
    const current = await getCurrentVersionFile(tx, { documentId: input.documentId });
    // Unreachable: createDocument inserts version 1 with the document and none is ever deleted.
    if (current === null) throw new Error(`Document ${input.documentId} has no version`);
    const queued = await supersedeWithVersion(tx, {
      documentId: input.documentId,
      fileName: current.fileName,
      pdf: current.pdf,
    });
    return { outcome: "queued", queued };
  });
}

/** Requeues the current version when it failed, restarting its attempt count. Null otherwise. */
export async function retryVersion(
  sql: Sql,
  input: { documentId: string },
): Promise<QueuedVersion | null> {
  return sql.begin(async (tx) => {
    // Without the lock a concurrent upload could commit a newer version between the check of
    // which version is current and the update, requeueing a version that is no longer current.
    const document = await lockDocument(tx, { id: input.documentId });
    if (document === null) return null;
    const row = await requeueFailedCurrentVersion(tx, { documentId: input.documentId });
    return row === null ? null : { versionId: row.id, version: row.version };
  });
}

// Runs with the document locked. Superseding before the insert leaves the new version the only
// unfinished one, and the cancelled attempts' commits then write nothing.
async function supersedeWithVersion(
  tx: Parameters<typeof insertNextVersion>[0],
  input: NewVersion,
): Promise<QueuedVersion> {
  await supersedeUnfinishedVersions(tx, { documentId: input.documentId });
  await cancelRunningAttempts(tx, { documentId: input.documentId });
  return insertQueuedVersion(tx, input);
}

async function insertQueuedVersion(
  tx: Parameters<typeof insertNextVersion>[0],
  input: NewVersion,
): Promise<QueuedVersion> {
  const row = await insertNextVersion(tx, {
    documentId: input.documentId,
    fileName: input.fileName,
    pdf: toBuffer(input.pdf),
  });
  // Unreachable: the caller inserted or locked the document in this transaction.
  if (row === null) throw new Error(`Document ${input.documentId} vanished mid-transaction`);
  return { versionId: row.id, version: row.version };
}
