import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';

export type PulseSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function connect(): PulseSocket {
  return io({ transports: ['websocket', 'polling'] });
}
