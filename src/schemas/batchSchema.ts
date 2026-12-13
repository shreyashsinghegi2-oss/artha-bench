import { z } from 'zod';

/**
 * Body of POST /api/batches. Every field is optional: an empty body runs the whole suite.
 * Out-of-range numbers are accepted here and clamped by the route.
 */
export const batchRequestSchema = z.object({
  scenarioIds: z.array(z.string()).optional(),
  concurrency: z.number().default(2),
  retryCount: z.number().default(1),
});
