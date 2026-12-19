import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, Profile, RoomView } from '../../../shared/protocol';
import { socket } from './socket';

export function useRoom(code: string, profile: Profile | null) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [syncToken, setSyncToken] = useState(0);
  const clockOffset = useRef(0);

  useEffect(() => {
    if (!profile) return;
    const join = () => {
      socket.emit('room:join', { code, profile }, (res: { ok: boolean; error?: string }) => {
        if (!res.ok) setError(res.error ?? 'Erreur inconnue');
        else {
          setError(null);
          setSyncToken((t) => t + 1);
        }
      });
    };
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);
    const onState = (v: RoomView) => {
      clockOffset.current = v.serverNow - Date.now();
      setRoom(v);
    };
    const onMsg = (m: ChatMessage) => setMessages((prev) => [...prev.slice(-49), m]);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('chat:msg', onMsg);
    if (socket.connected) join();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('chat:msg', onMsg);
    };
    // le profil est relu à chaque (re)connexion ; on ne rejoint pas à chaque frappe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, profile?.playerId, !!profile?.name]);

  const serverNow = useCallback(() => Date.now() + clockOffset.current, []);
  return { room, error, connected, messages, serverNow, syncToken };
}
