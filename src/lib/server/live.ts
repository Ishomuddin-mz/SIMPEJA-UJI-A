import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { players, roomEvents } from "@/db/schema";
import type { RoomEvent } from "@/lib/types";

/*
 * The busiest part of the server: every player reports here all the time.
 * Requests that arrive together share one write and one read, so the database
 * does about the same work for five players as for five hundred.
 */

/** Animation code stored for players who closed the game. */
export const LEFT = 15;

/** Runs that started long ago are skipped early, which keeps the public room fast as it ages. */
export const isRecent = sql`${players.createdAt} > now() - interval '12 hours'`;
export const isOnline = sql<boolean>`(${players.lastSeen} > now() - interval '10 seconds' and ${players.anim} <> ${LEFT})`;

/** Shares a running query, and then its result for `keep` milliseconds, between everyone who asks for it. */
export function sharedRead<K, T>(keep: (value: T) => number) {
  const reads = new Map<K, { until: number; value: Promise<T> }>();
  return {
    read(key: K, load: () => Promise<T>): Promise<T> {
      const now = Date.now();
      const known = reads.get(key);
      if (known && known.until > now) return known.value;
      for (const [old, { until }] of reads) if (until < now - 60_000) reads.delete(old);

      const read = { until: Infinity, value: load() };
      reads.set(key, read);
      read.value.then(
        (value) => (read.until = Date.now() + keep(value)),
        () => reads.get(key) === read && reads.delete(key),
      );
      return read.value;
    },
    forget(key: K) {
      reads.delete(key);
    },
  };
}

interface Report {
  id: string;
  token: string;
  room_id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  anim: number;
  trail: string;
}

const WRITE_WINDOW = 15;
let batch: { reports: Report[]; names: Promise<Map<string, string>> } | null = null;

async function save(reports: Report[]): Promise<Map<string, string>> {
  const { rows } = await db.execute<{ id: string; name: string }>(sql`
    update players
    set x = r.x, y = r.y, z = r.z, heading = r.heading, anim = r.anim, trail = r.trail, last_seen = now()
    from jsonb_to_recordset(${JSON.stringify(reports)}::jsonb)
      as r(id uuid, token uuid, room_id int, x real, y real, z real, heading real, anim smallint, trail text)
    where players.id = r.id and players.token = r.token and players.room_id = r.room_id
    returning players.id, players.name`);
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** Stores where a player is. Resolves to their name, or undefined when the credentials are wrong. */
export async function reportPosition(report: Report): Promise<string | undefined> {
  if (!batch) {
    const reports: Report[] = [];
    const names = new Promise((resolve) => setTimeout(resolve, WRITE_WINDOW)).then(() => {
      batch = null;
      return save(reports);
    });
    batch = { reports, names };
  }
  batch.reports.push(report);
  return (await batch.names).get(report.id);
}

export interface Position {
  id: string;
  x: number;
  z: number;
  at: number;
  trail: number[];
}

/** The players closest to a point, nearest first. Avoids sorting the whole crowd for every request. */
export function closest(crowd: Position[], x: number, z: number, limit: number, except: string): Position[] {
  const found: Position[] = [];
  const distances: number[] = [];
  for (const player of crowd) {
    if (player.id === except) continue;
    const distance = (player.x - x) ** 2 + (player.z - z) ** 2;
    if (found.length === limit && distance >= distances[limit - 1]) continue;
    let at = Math.min(found.length, limit - 1);
    while (at > 0 && distances[at - 1] > distance) {
      found[at] = found[at - 1];
      distances[at] = distances[at - 1];
      at--;
    }
    found[at] = player;
    distances[at] = distance;
  }
  return found;
}

interface Crowd {
  players: Position[];
  events: RoomEvent[];
  /** Database clock minus the clock of this server. */
  clock: number;
}

const crowds = sharedRead<number, Crowd>(({ players }) => Math.min(400, 60 + players.length * 3));

/** Everyone who is online in a room, plus its latest news. */
export function readCrowd(roomId: number): Promise<Crowd> {
  return crowds.read(roomId, async () => {
    const [online, events] = await Promise.all([
      db
        .select({
          id: players.id,
          x: players.x,
          z: players.z,
          trail: players.trail,
          at: sql<number>`(extract(epoch from ${players.lastSeen}) * 1000)::float8`,
          now: sql<number>`(extract(epoch from now()) * 1000)::float8`,
        })
        .from(players)
        .where(and(eq(players.roomId, roomId), isRecent, isOnline)),
      db
        .select({
          id: roomEvents.id,
          playerId: roomEvents.playerId,
          name: roomEvents.name,
          type: roomEvents.type,
          value: roomEvents.value,
        })
        .from(roomEvents)
        .where(and(eq(roomEvents.roomId, roomId), gt(roomEvents.createdAt, sql`now() - interval '15 seconds'`)))
        .orderBy(desc(roomEvents.id))
        .limit(200),
    ]);
    return {
      // Somebody who has only just joined has no position yet.
      players: online.flatMap(({ now: _now, trail, ...row }) => (trail ? [{ ...row, trail: JSON.parse(trail) as number[] }] : [])),
      events: events.reverse() as RoomEvent[],
      clock: (online[0]?.now ?? Date.now()) - Date.now(),
    };
  });
}
