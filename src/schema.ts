import { z } from 'zod';
import { CATEGORIES } from './types.js';

export const TriageSchema = z.object({
  category: z.enum(CATEGORIES),
  confidence: z.enum(['low', 'medium', 'high']),
  reasoning: z.string().min(1).max(600),
  suggestedNextStep: z.string().min(1).max(400),
});
