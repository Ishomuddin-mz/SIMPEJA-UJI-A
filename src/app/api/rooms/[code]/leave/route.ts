import { z } from "zod";
import { handle, playerCredentials, readBody } from "@/lib/server/http";
import { findRoom, leaveRoom } from "@/lib/server/rooms";

export const dynamic = "force-dynamic";

const schema = z.object(playerCredentials);

/** Sent as a beacon when a player closes the tab, so others see them go at once. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const body = await readBody(request, schema);
    const room = body && (await findRoom((await params).code));
    if (room) await leaveRoom(room.id, body.playerId, body.token);
    return new Response(null, { status: 204 });
  });
}
