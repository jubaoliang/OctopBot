/**
 * The realtime model's WebSocket. React Native's WebSocket takes request
 * headers as a third argument (the browser one cannot), which is how the
 * user's own API key reaches the model; it lives here so a HarmonyOS shim
 * can swap it.
 */
import type { ConnectSocket } from '@/core/voice-call/engine';

type HeaderWebSocket = new (
  url: string,
  protocols: string[] | null,
  options: { headers: Record<string, string> },
) => WebSocket;

export const connectRealtimeSocket: ConnectSocket = (url, headers, handlers) => {
  const Socket = WebSocket as unknown as HeaderWebSocket;
  const socket = new Socket(url, null, { headers });
  let closed = false;
  socket.onopen = () => handlers.onOpen();
  socket.onmessage = event => handlers.onMessage(event.data);
  socket.onerror = event => {
    const message = (event as unknown as { message?: unknown }).message;
    handlers.onError(typeof message === 'string' ? message : null);
  };
  socket.onclose = event => {
    if (!closed) {
      closed = true;
      handlers.onClose(typeof event.code === 'number' ? event.code : null);
    }
  };
  return {
    send: data => {
      if (socket.readyState === socket.OPEN) {
        socket.send(data);
      }
    },
    close: () => {
      closed = true;
      socket.close();
    },
  };
};
