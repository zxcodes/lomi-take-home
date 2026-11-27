import { z } from "zod";

export const EXTRACTION_QUEUE = "extraction";

// Ids only: the version row in Postgres is the job, and the sweeper re-enqueues anything Redis
// loses. The id's format is the schema's to decide; this contract only carries it.
export const ExtractionJob = z.strictObject({ versionId: z.string().min(1) });
export type ExtractionJob = z.infer<typeof ExtractionJob>;
