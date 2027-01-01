import { z } from "zod";

// Contract between the clients (web app, extension) and the auth Worker. All bodies are POST JSON.

export const TokenRequestSchema = z.object({
  code: z.string().min(1).max(2048),
  codeVerifier: z.string().min(43).max(128),
  redirectUri: z.url(),
});

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1).max(2048),
});

export const TokenResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number(), // seconds
  refreshToken: z.string().optional(),
});

export const WorkerErrorSchema = z.object({
  error: z.enum(["reauth", "bad-request", "forbidden", "upstream"]),
});

export type TokenRequest = z.infer<typeof TokenRequestSchema>;
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;
export type TokenResponse = z.infer<typeof TokenResponseSchema>;
export type WorkerError = z.infer<typeof WorkerErrorSchema>;
