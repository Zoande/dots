import { z } from 'zod';
import type { Army, Garrison, Impact } from '../game-core/model';
export const PROTOCOL_VERSION = 1;
export interface GameTicketClaims {
  audience: 'game-server';
  account: string;
  nonce: string;
  protocolVersion: 1;
  expiresAt: number;
}
const id = z.number().int().nonnegative(),
  point = z.tuple([z.number().finite().min(0).max(5935), z.number().finite().min(0).max(3950)]);
export const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('claim'), country: id, key: z.uuid() }),
  z.object({
    type: z.literal('order'),
    key: z.uuid(),
    order: z.object({
      source: z.object({ kind: z.enum(['province', 'army']), id }),
      percent: z.number().int().min(1).max(100),
      target: point,
      queue: z.boolean(),
    }),
  }),
  z.object({ type: z.literal('sync') }),
]);
export type Command = z.infer<typeof command>;
export interface PublicSeat {
  country: number;
  eliminated: boolean;
}
export interface Replica {
  time: number;
  garrisons: Record<number, Garrison>;
  armies: Army[];
  seats: PublicSeat[];
}
export type Packet =
  | {
      type: 'baseline';
      revision: number;
      world: string;
      country: number | null;
      state: Replica;
      speed: number;
      zone: string;
      epoch: number;
      anchorWall: number;
    }
  | {
      type: 'delta';
      base: number;
      revision: number;
      time: number;
      epoch: number;
      anchorWall: number;
      seats: PublicSeat[];
      garrisons: Record<number, Garrison>;
      add: Army[];
      remove: number[];
      casualties: Record<number, number[]>;
      queues: Record<number, Army['queue']>;
      impacts: Impact[];
    }
  | { type: 'ack'; key: string; army?: number; country?: number; error?: string };
