import { z } from "zod";
import { ensureDatabase } from "@/db/bootstrap";

export function fail(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

/** Parses and validates a JSON body. Returns null when it does not match. */
export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T> | null> {
  try {
    const result = schema.safeParse(await request.json());
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Runs a handler once the database is ready and turns crashes into a readable reply. */
export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    await ensureDatabase();
    return await run();
  } catch (error) {
    console.error(error);
    return fail("Server sedang bermasalah. Coba lagi sebentar.", 500);
  }
}

export const playerCredentials = { playerId: z.uuid(), token: z.uuid() };
