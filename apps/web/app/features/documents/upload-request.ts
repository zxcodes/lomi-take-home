import { ApiError, ExtractionAccepted } from "@doc-review/protocol/api";

// Uploads are multipart posts to the REST routes, not server functions: the browser streams
// the file and the route answers 202 as soon as the PDF and a queued version are saved.
async function postExtraction(path: string, body: FormData): Promise<ExtractionAccepted> {
  const response = await fetch(path, { method: "POST", body });
  if (!response.ok) {
    // An error body is an ApiError when the route produced it; a proxy or crash may send none.
    const failure = ApiError.safeParse(await response.json().catch(() => null));
    throw new Error(
      failure.success ? failure.data.error.message : `Upload failed with HTTP ${response.status}.`,
    );
  }
  return ExtractionAccepted.parse(await response.json());
}

/** `POST /documents` with `type`, `file` and an optional `title`. */
export function uploadDocument(form: FormData): Promise<ExtractionAccepted> {
  return postExtraction("/documents", form);
}

/** `POST /documents/:id/versions` with `file`. */
export function uploadDocumentVersion(
  documentId: string,
  form: FormData,
): Promise<ExtractionAccepted> {
  return postExtraction(`/documents/${encodeURIComponent(documentId)}/versions`, form);
}
