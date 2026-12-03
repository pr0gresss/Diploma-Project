import { z } from 'zod';

/** Source content and prompts are never accepted from the caller. */
export const generateStudyGuideSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(255).optional(),
});

export const generatedStudyGuideSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(512000),
});
