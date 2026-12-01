/**
 * CRYPTORA — Auth Validators Type Declarations
 */

import { z } from 'zod';

export declare const registerSchema: z.ZodObject<{
  email: z.ZodType<string>;
  displayName: z.ZodOptional<z.ZodString>;
  password: z.ZodString;
}>;

export declare const loginSchema: z.ZodObject<{
  email: z.ZodType<string>;
  password: z.ZodString;
}>;

export declare const updateProfileSchema: z.ZodObject<{
  displayName: z.ZodString;
}>;

export declare const blockUserSchema: z.ZodObject<{
  userId: z.ZodString;
}>;

export declare const verifyEmailSchema: z.ZodObject<{
  token: z.ZodString;
}>;

export declare const resendSchema: z.ZodObject<{
  email: z.ZodType<string>;
}>;

export declare const verifyCodeSchema: z.ZodObject<{
  email: z.ZodType<string>;
  code: z.ZodString;
}>;
