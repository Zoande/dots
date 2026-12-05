import { createGameTickets } from '@elitedevs-org/auth/game-ticket';
import { PROTOCOL_VERSION } from '../../packages/protocol';
import { ticketSecret } from './config';

export const ticketApplication = 'dots';

export function worldTickets(world: string) {
  return createGameTickets({
    application: ticketApplication,
    audience: 'dots-world:' + world,
    protocolVersion: PROTOCOL_VERSION,
    signingKeyId: 'current',
    keys: { current: ticketSecret() },
    lifetimeMs: 30_000,
  });
}
