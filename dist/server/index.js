"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const ws_1 = require("ws");
const http_1 = require("http");
const path_1 = __importDefault(require("path"));
const uuid_1 = require("uuid");
const game_1 = require("../engine/game");
function redact(state, you) {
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
const app = (0, express_1.default)();
const httpServer = (0, http_1.createServer)(app);
const wss = new ws_1.WebSocketServer({ server: httpServer });
const rooms = new Map();
// Serve static client from project root's public directory
app.use(express_1.default.static(path_1.default.join(process.cwd(), "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));
wss.on("connection", (ws) => {
    let room;
    let playerId;
    ws.on("message", (data) => {
        try {
            const msg = JSON.parse(String(data));
            if (msg.type === "create_room") {
                const id = (0, uuid_1.v4)().slice(0, 6);
                const r = { id, conns: [] };
                rooms.set(id, r);
                ws.send(JSON.stringify({ type: "room_created", roomId: id }));
            }
            else if (msg.type === "join_room") {
                const r = rooms.get(msg.roomId);
                if (!r)
                    return ws.send(JSON.stringify({ type: "error", error: "Room not found" }));
                playerId = (0, uuid_1.v4)();
                r.conns.push({ playerId, ws });
                room = r;
                ws.send(JSON.stringify({ type: "joined", roomId: r.id, playerId }));
            }
            else if (msg.type === "start") {
                if (!room)
                    return;
                if (room.state)
                    return; // already started
                const players = room.conns.map((c, i) => ({ id: c.playerId, name: `P${i + 1}` }));
                room.state = (0, game_1.createGame)(players);
                broadcast(room, () => redact(room.state, playerId));
            }
            else if (msg.type === "discard") {
                if (!room?.state || !playerId)
                    return;
                const res = (0, game_1.applyDiscardAndEffect)(room.state, { ...msg.params, playerId });
                if (!res.ok)
                    return ws.send(JSON.stringify({ type: "error", error: res.error }));
                broadcast(room, () => redact(room.state, playerId));
            }
            else if (msg.type === "end_turn") {
                if (!room?.state)
                    return;
                (0, game_1.nextPlayer)(room.state);
                if ((0, game_1.isGameOver)(room.state)) {
                    // Simple end broadcast with scores
                    const s = (0, game_1.scores)(room.state);
                    console.log("Game over", s);
                }
                broadcast(room, () => redact(room.state, playerId));
            }
        }
        catch (e) {
            ws.send(JSON.stringify({ type: "error", error: e?.message ?? String(e) }));
        }
    });
    ws.on("close", () => {
        if (!room || !playerId)
            return;
        room.conns = room.conns.filter(c => c.playerId !== playerId);
    });
});
function broadcast(room, getStateFor) {
    for (const c of room.conns) {
        const view = getStateFor(c.playerId);
        c.ws.send(JSON.stringify({ type: "state", state: view }));
    }
}
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
httpServer.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
//# sourceMappingURL=index.js.map