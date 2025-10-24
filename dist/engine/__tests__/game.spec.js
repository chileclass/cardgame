"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const game_1 = require("../../engine/game");
function makeCard(bit, effect = null) {
    return { id: Math.random().toString(36).slice(2, 8), bit, effect };
}
(0, vitest_1.describe)('Switch 2 engine', () => {
    (0, vitest_1.it)('initializes with default rules, hands, and RAM blocks', () => {
        const state = (0, game_1.createGame)([
            { id: 'a', name: 'A' },
            { id: 'b', name: 'B' },
        ], undefined, { numInitialHandCards: 4, numInitialRamBlocks: 3 });
        (0, vitest_1.expect)(state.players.length).toBe(2);
        (0, vitest_1.expect)(state.players[0].hand.length).toBe(4);
        (0, vitest_1.expect)(state.players[1].hand.length).toBe(4);
        (0, vitest_1.expect)(state.ramBlocks.length).toBe(3);
        (0, vitest_1.expect)(state.rules.semaphore).toBe('default');
        (0, vitest_1.expect)(state.rules.input).toBe('default');
        (0, vitest_1.expect)(state.rules.transfer).toBe('default');
        (0, vitest_1.expect)(state.rules.ram).toBe('default');
        (0, vitest_1.expect)(state.rules.branching).toBe('default');
        (0, vitest_1.expect)(state.rules.star).toBe('default');
    });
    (0, vitest_1.it)('captures a RAM block when hand matches it exactly', () => {
        const state = (0, game_1.createGame)([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 0 });
        const blockCards = [makeCard(0), makeCard(1), makeCard(0)];
        state.ramBlocks.push({ id: 'ram1', cards: [...blockCards] });
        state.players[0].hand = [...blockCards];
        (0, game_1.checkAndCaptureRamSequences)(state, state.players[0]);
        (0, vitest_1.expect)(state.ramBlocks.length).toBe(0);
        (0, vitest_1.expect)(state.players[0].vault.length).toBe(1);
        (0, vitest_1.expect)(state.players[0].vault[0].length).toBe(3);
    });
    (0, vitest_1.it)('semaphore default: draw to one end, discard opposite end to RAM', () => {
        const state = (0, game_1.createGame)([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 1 });
        // Setup source deck for deterministic draw
        state.sourceDeck.push(makeCard(1)); // top of deck
        state.players[0].hand = [makeCard(0), makeCard(1), makeCard(0)];
        const res = (0, game_1.applyDiscardAndEffect)(state, {
            playerId: 'p',
            discardFrom: 'left',
            placeDrawn: 'right',
        });
        (0, vitest_1.expect)(res.ok).toBe(true);
        const totalRamCards = state.ramBlocks.reduce((sum, b) => sum + b.cards.length, 0);
        const vaultCaptured = state.players[0].vault.some(v => v.length >= 2);
        (0, vitest_1.expect)(totalRamCards >= 2 || vaultCaptured).toBe(true);
    });
    (0, vitest_1.it)('leak effect discards all same-bit cards (with cascade allowed)', () => {
        const leakCard = makeCard(1, { type: 'leak' });
        const state = (0, game_1.createGame)([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 1 });
        state.players[0].hand = [makeCard(1), leakCard, makeCard(0), makeCard(1)];
        const beforeLen = state.players[0].hand.length;
        const res = (0, game_1.applyDiscardAndEffect)(state, {
            playerId: 'p',
            discardFrom: 'right',
            placeDrawn: 'left',
        });
        (0, vitest_1.expect)(res.ok).toBe(true);
        const afterLen = state.players[0].hand.length;
        (0, vitest_1.expect)(afterLen).toBeLessThan(beforeLen);
    });
});
//# sourceMappingURL=game.spec.js.map