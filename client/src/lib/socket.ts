import { io, type Socket } from 'socket.io-client';
import { SERVER_URL } from './config';

export const socket: Socket = io(SERVER_URL || undefined, {
  transports: ['websocket', 'polling'],
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});

export function emitAck<T = object>(event: string, payload?: unknown): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload ?? null, (err: Error | null, res: ({ ok: true } & T) | { ok: false; error: string }) => {
      if (err) resolve({ ok: false, error: 'Le serveur ne répond pas. Vérifie ta connexion.' });
      else resolve(res);
    });
  });
}
