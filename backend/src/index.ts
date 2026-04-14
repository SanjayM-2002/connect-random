import { WebSocketServer, WebSocket } from "ws";

const PORT = 8080;

interface UserSocket extends WebSocket {
  name?: string;
  partner?: UserSocket;
}

let waitingUser: UserSocket | null = null;

const wss = new WebSocketServer({ port: PORT });

wss.on("connection", (ws: UserSocket) => {
  console.log("New connection");

  ws.on("message", (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case "join": {
        ws.name = msg.name;
        console.log(`${ws.name} joined`);

        if (waitingUser && waitingUser.readyState === WebSocket.OPEN) {
          // Match them
          ws.partner = waitingUser;
          waitingUser.partner = ws;

          // The waiting user creates the offer
          ws.partner.send(
            JSON.stringify({ type: "matched", partnerName: ws.name, shouldOffer: true })
          );
          ws.send(
            JSON.stringify({ type: "matched", partnerName: ws.partner.name, shouldOffer: false })
          );

          console.log(`Matched: ${ws.name} <-> ${ws.partner.name}`);
          waitingUser = null;
        } else {
          // Wait for a partner
          waitingUser = ws;
          ws.send(JSON.stringify({ type: "waiting" }));
          console.log(`${ws.name} is waiting`);
        }
        break;
      }

      case "offer":
      case "answer":
      case "ice-candidate":
      case "chat": {
        // Forward to partner
        if (ws.partner && ws.partner.readyState === WebSocket.OPEN) {
          ws.partner.send(JSON.stringify(msg));
        }
        break;
      }
    }
  });

  ws.on("close", () => {
    console.log(`${ws.name || "Unknown"} disconnected`);

    // If this was the waiting user, clear the queue
    if (waitingUser === ws) {
      waitingUser = null;
    }

    // Notify partner and put them back in the waiting queue
    if (ws.partner && ws.partner.readyState === WebSocket.OPEN) {
      ws.partner.partner = undefined;
      ws.partner.send(JSON.stringify({ type: "partner-left" }));

      // Put the remaining user back in queue
      if (!waitingUser) {
        waitingUser = ws.partner;
        ws.partner.send(JSON.stringify({ type: "waiting" }));
        console.log(`${ws.partner.name} is back to waiting`);
      }
    }
  });
});

console.log(`Signaling server running on ws://localhost:${PORT}`);
