import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';

export type PulseSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const ACK_TIMEOUT_MS = 5_000;

export function createSocket(): PulseSocket {
  return io({ transports: ['websocket', 'polling'], autoConnect: false });
}
