import { randomUUID } from "node:crypto";

import { addVersion, createDocument } from "@doc-review/database/uploads";
import type { ExtractionAccepted } from "@doc-review/protocol/api";
import { DocumentType } from "@doc-review/protocol/documents";
import { z } from "zod";

import { ApiFailure } from "./api-error.server";
import { sql } from "./db.server";
import { enqueueExtraction } from "./queue.server";

// Uploads commit the PDF and a queued version to Postgres, then enqueue best effort and return.
// Nothing here waits on parsing or the LLM.

const MAX_PDF_BYTES = 10 * 1024 * 1024;
// Room for the multipart boundaries and the other fields around the file.
const MAX_BODY_BYTES = MAX_PDF_BYTES + 64 * 1024;
const PDF_MAGIC = new TextEncoder().encode("%PDF-");

const tooLarge = () => new ApiFailure("invalid_request", "The PDF is larger than 10 MB.");

/** Reads a multipart body, refusing it as soon as it passes the size cap. */
async function readForm(request: Request): Promise<FormData> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data") || request.body === null) {
    throw new ApiFailure("invalid_request", "Send the upload as multipart/form-data.");
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw tooLarge();
  // A missing or false Content-Length must not let an unbounded body through: count as it streams.
  let received = 0;
  const bounded = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_BODY_BYTES) controller.error(tooLarge());
        else controller.enqueue(chunk);
      },
    }),
  );
  try {
    return await new Response(bounded, { headers: { "content-type": contentType } }).formData();
  } catch {
    if (received > MAX_BODY_BYTES) throw tooLarge();
    throw new ApiFailure("invalid_request", "The upload is not valid multipart form data.");
  }
}

const FileField = z.instanceof(File, { error: "Attach the PDF as the `file` field." });
const TitleField = z.string().trim().min(1).max(200).optional();

type Pdf = { fileName: string; bytes: Uint8Array };

async function readPdf(form: FormData): Promise<Pdf> {
  const file = FileField.safeParse(form.get("file"));
  if (!file.success) throw new ApiFailure("invalid_request", "Attach the PDF as the `file` field.");
  if (file.data.size > MAX_PDF_BYTES) throw tooLarge();
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  // The magic bytes, not the client's Content-Type: cheap, and the client cannot lie about it.
  if (bytes.length < PDF_MAGIC.length || PDF_MAGIC.some((byte, index) => bytes[index] !== byte)) {
    throw new ApiFailure("invalid_request", "The file is not a PDF.");
  }
  const fileName = file.data.name.trim().slice(0, 255);
  return { fileName: fileName === "" ? "document.pdf" : fileName, bytes };
}

/** `POST /documents`: a new document from `type`, `file` and an optional `title`. */
export async function uploadDocument(request: Request): Promise<ExtractionAccepted> {
  const form = await readForm(request);
  const type = DocumentType.safeParse(form.get("type"));
  if (!type.success) {
    throw new ApiFailure(
      "invalid_request",
      `Set \`type\` to one of ${DocumentType.options.join(", ")}.`,
    );
  }
  const title = TitleField.safeParse(form.get("title") ?? undefined);
  if (!title.success) {
    throw new ApiFailure("invalid_request", "A `title` must be 1 to 200 characters.");
  }
  const pdf = await readPdf(form);
  const id = randomUUID();
  const queued = await createDocument(sql, {
    id,
    type: type.data,
    // The file name may be longer than a title may be.
    title: title.data ?? pdf.fileName.slice(0, 200),
    fileName: pdf.fileName,
    pdf: pdf.bytes,
  });
  // Unreachable in practice: a fresh random id does not collide.
  if (queued === null) throw new Error(`Generated document id ${id} already exists`);
  await enqueueExtraction(queued.versionId);
  return { id, version: queued.version, status: "queued" };
}

/** `POST /documents/:id/versions`: supersedes any unfinished version and queues the new one. */
export async function uploadVersion(
  request: Request,
  documentId: string,
): Promise<ExtractionAccepted> {
  const form = await readForm(request);
  const pdf = await readPdf(form);
  const queued = await addVersion(sql, { documentId, fileName: pdf.fileName, pdf: pdf.bytes });
  if (queued === null) throw new ApiFailure("not_found", `No document ${documentId}.`);
  await enqueueExtraction(queued.versionId);
  return { id: documentId, version: queued.version, status: "queued" };
}
