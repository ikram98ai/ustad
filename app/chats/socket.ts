import { io, Socket } from "socket.io-client";

let socket: Socket | undefined;

// Single shared connection to the app's own origin — server.js attaches
// Socket.IO to the same HTTP server that serves Next.
export const getSocket = (): Socket => {
  // Only WebSocket: the other way makes many small requests, which could each reach
  // a different process of ours.
  if (!socket) socket = io({ transports: ["websocket"] });
  return socket;
};
