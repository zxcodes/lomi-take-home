import { z } from "zod";

export const DocumentType = z.enum(["invoice", "lease", "market_report"]);
export type DocumentType = z.infer<typeof DocumentType>;

export const VersionStatus = z.enum(["queued", "extracting", "extracted", "failed"]);
export type VersionStatus = z.infer<typeof VersionStatus>;

export const FieldValueType = z.enum(["string", "date", "money", "number", "percent"]);
export type FieldValueType = z.infer<typeof FieldValueType>;

export const ReviewState = z.enum(["pending", "approved", "corrected"]);
export type ReviewState = z.infer<typeof ReviewState>;
