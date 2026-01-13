import { roomList, server, socketServer } from "./app";
import { initWorkers } from "./mediasoup/worker";
import { websocketConnection } from "./ws/ws";

(async () => {
  try {
    // 1. CRITICAL: Workers FIRST (mediasoup infrastructure)
    console.log("Initializing mediasoup workers...");
    await initWorkers();
    console.log("✅ mediasoup workers ready");

    // 2. THEN start WebSocket
    websocketConnection(socketServer, roomList);

    // 3. FINALLY start HTTP server
    const port = process.env.PORT || 3405;
    server.listen(port, () => {
      console.log(`🚀 Server listening on http://localhost:${port}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
})();
