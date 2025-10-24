import { describe, it, expect } from 'vitest';
import {
  createGame,
  checkAndCaptureRamSequences,
  applyDiscardAndEffect,
  type Card,
  type Bit,
  type ApplyDiscardParams,
} from '../../engine/game';

function makeCard(bit: Bit, effect: Card['effect'] = null): Card {
  return { id: Math.random().toString(36).slice(2, 8), bit, effect };
}

describe('Switch 2 engine', () => {
  it('initializes with default rules, hands, and RAM blocks', () => {
    const state = createGame([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ], undefined, { numInitialHandCards: 4, numInitialRamBlocks: 3 });

    expect(state.players.length).toBe(2);
    expect(state.players[0]!.hand.length).toBe(4);
    expect(state.players[1]!.hand.length).toBe(4);
    expect(state.ramBlocks.length).toBe(3);

    expect(state.rules.semaphore).toBe('default');
    expect(state.rules.input).toBe('default');
    expect(state.rules.transfer).toBe('default');
    expect(state.rules.ram).toBe('default');
    expect(state.rules.branching).toBe('default');
    expect(state.rules.star).toBe('default');
  });

  it('captures a RAM block when hand matches it exactly', () => {
    const state = createGame([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 0 });
    const blockCards = [makeCard(0), makeCard(1), makeCard(0)];
    state.ramBlocks.push({ id: 'ram1', cards: [...blockCards] });
    state.players[0]!.hand = [...blockCards];

    checkAndCaptureRamSequences(state, state.players[0]!);

    expect(state.ramBlocks.length).toBe(0);
    expect(state.players[0]!.vault.length).toBe(1);
    expect(state.players[0]!.vault[0]!.length).toBe(3);
  });

  it('semaphore default: draw to one end, discard opposite end to RAM', () => {
    const state = createGame([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 1 });
    // Setup source deck for deterministic draw
    state.sourceDeck.push(makeCard(1)); // top of deck
    state.players[0]!.hand = [makeCard(0), makeCard(1), makeCard(0)];

    const res = applyDiscardAndEffect(state, {
      playerId: 'p',
      discardFrom: 'left',
      placeDrawn: 'right',
    } satisfies ApplyDiscardParams);

    expect(res.ok).toBe(true);
    const totalRamCards = state.ramBlocks.reduce((sum, b) => sum + b.cards.length, 0);
    const vaultCaptured = state.players[0]!.vault.some(v => v.length >= 2);
    expect(totalRamCards >= 2 || vaultCaptured).toBe(true);
  });

  it('leak effect discards all same-bit cards (with cascade allowed)', () => {
    const leakCard = makeCard(1, { type: 'leak' });
    const state = createGame([{ id: 'p', name: 'P' }], [], { numInitialHandCards: 0, numInitialRamBlocks: 1 });
    state.players[0]!.hand = [makeCard(1), leakCard, makeCard(0), makeCard(1)];

    const beforeLen = state.players[0]!.hand.length;
    const res = applyDiscardAndEffect(state, {
      playerId: 'p',
      discardFrom: 'right',
      placeDrawn: 'left',
    } satisfies ApplyDiscardParams);

    expect(res.ok).toBe(true);
    const afterLen = state.players[0]!.hand.length;
    expect(afterLen).toBeLessThan(beforeLen);
  });
});
