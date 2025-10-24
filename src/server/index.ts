import express from "express";
import { WebSocketServer } from "ws";
import { createServer } from "http";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import {
  createGame,
  applyDiscardAndEffect,
  nextPlayer,
  isGameOver,
  scores,
  type GameState,
  type ApplyDiscardParams,
} from "../engine/game";

type ClientMsg =
  | { type: "create_room"; name: string }
  | { type: "join_room"; roomId: string; name: string }
  | { type: "start" }
  | { type: "discard"; params: ApplyDiscardParams }
  | { type: "end_turn" };

type ServerMsg =
  | { type: "room_created"; roomId: string }
  | { type: "joined"; roomId: string; playerId: string }
  | { type: "state"; state: GameStateForClient }
  | { type: "error"; error: string };

interface PlayerConn {
  playerId: string;
  ws: WebSocket;
}

interface Room {
  id: string;
  conns: PlayerConn[];
  state?: GameState;
}

type WebSocket = import("ws").WebSocket;

// Redact hidden info for other players
interface GameStateForClient extends Omit<GameState, "players"> {
  you: string; // playerId for this client
  players: Array<{
    id: string;
    name: string;
    hand: Array<{ id: string; bit: 0 | 1; effect?: any } | { id: string; bit: 0 | 1 }>; // effect only for self
    vault: string[]; // lengths as summary
  }>;
  sourceCount: number;
}

function redact(state: GameState, you: string): GameStateForClient {
  return {
    ...state,
    you,
    sourceCount: state.sourceDeck.length,
    players: state.players.map(p => ({
      id: p.id,
      name: p.name,
      hand: p.hand.map(c => (p.id === you ? { id: c.id, bit: c.bit, effect: c.effect } : { id: c.id, bit: c.bit })),
      vault: p.vault.map(v => String(v.length)),
    })),
  };
}

const app = express();
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });

const rooms = new Map<string, Room>();

// Serve static client from project root's public directory
app.use(express.static(path.join(process.cwd(), "public")));

app.get("/health", (_req, res) => res.json({ ok: true }));

wss.on("connection", (ws) => {
  let room: Room | undefined;
  let playerId: string | undefined;

  ws.on("message", (data) => {
    try {
      const msg = JSON.parse(String(data)) as ClientMsg;
      if (msg.type === "create_room") {
        const id = uuidv4().slice(0, 6);
        const r: Room = { id, conns: [] };
        rooms.set(id, r);
        ws.send(JSON.stringify({ type: "room_created", roomId: id } satisfies ServerMsg));
      } else if (msg.type === "join_room") {
        const r = rooms.get(msg.roomId);
        if (!r) return ws.send(JSON.stringify({ type: "error", error: "Room not found" } satisfies ServerMsg));
        playerId = uuidv4();
        r.conns.push({ playerId, ws });
        room = r;
        ws.send(JSON.stringify({ type: "joined", roomId: r.id, playerId } satisfies ServerMsg));
      } else if (msg.type === "start") {
        if (!room) return;
        if (room.state) return; // already started
        const players = room.conns.map((c, i) => ({ id: c.playerId, name: `P${i + 1}` }));
        room.state = createGame(players);
        broadcast(room, (pid) => redact(room!.state!, pid));
      } else if (msg.type === "discard") {
        if (!room?.state || !playerId) return;
        const res = applyDiscardAndEffect(room.state, { ...msg.params, playerId });
        if (!res.ok) return ws.send(JSON.stringify({ type: "error", error: res.error } satisfies ServerMsg));
        broadcast(room, (pid) => redact(room!.state!, pid));
      } else if (msg.type === "end_turn") {
        if (!room?.state) return;
        nextPlayer(room.state);
        if (isGameOver(room.state)) {
          // Simple end broadcast with scores
          const s = scores(room.state);
          console.log("Game over", s);
        }
        broadcast(room, (pid) => redact(room!.state!, pid));
      }
    } catch (e: any) {
      ws.send(JSON.stringify({ type: "error", error: e?.message ?? String(e) } satisfies ServerMsg));
    }
  });

  ws.on("close", () => {
    if (!room || !playerId) return;
    room.conns = room.conns.filter(c => c.playerId !== playerId);
  });
});

function broadcast(room: Room, getStateFor: (playerId: string) => GameStateForClient) {
  for (const c of room.conns) {
    const view = getStateFor(c.playerId);
    c.ws.send(JSON.stringify({ type: "state", state: view } satisfies ServerMsg));
  }
}

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

