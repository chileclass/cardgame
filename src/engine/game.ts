export type Bit = 0 | 1;

export type CardEffect =
  | { type: "gc_collect" }
  | { type: "load" }
  | { type: "ddos" }
  | { type: "social_engineering" }
  | { type: "leak" };

export interface Card {
  id: string; // unique id per card
  bit: Bit;
  // effect is hidden information; only holder should see in UI
  effect: CardEffect | null;
}

export interface Player {
  id: string;
  name: string;
  hand: Card[]; // ordered left -> right
  vault: Card[][]; // captured RAM blocks (sequence of cards)
}

export type RuleMode = "default" | "run";

export interface RulesState {
  semaphore: RuleMode; // affects draw/discard pattern
  input: RuleMode; // mandatory vs optional effects
  transfer: RuleMode; // draw source vs from other player end
  ram: RuleMode; // discard to RAM vs remove from game
  branching: RuleMode; // single block vs block tops allowed
  star: RuleMode; // numeric doubling
}

export interface GameConfig {
  numInitialHandCards: number; // default 4
  numInitialRamBlocks: number; // default 3
}

export interface RamBlock {
  id: string;
  cards: Card[]; // top at the end
}

export interface GameState {
  players: Player[];
  currentPlayerIndex: number;
  rules: RulesState;
  sourceDeck: Card[]; // face-down deck, end = top to draw
  ramBlocks: RamBlock[];
  removed: Card[]; // removed from game
  config: GameConfig;
  // transient: used to track if a rule effect already toggled this turn
  toggledThisTurn: Set<keyof RulesState>;
  // only one discard per turn is allowed
  hasDiscardedThisTurn: boolean;
  // for audit/logging
  turn: number;
}

export type Direction = "left" | "right";

export type ActionResult<T = unknown> =
  | {
      ok: true;
      state: GameState;
      data?: T;
    }
  | {
      ok: false;
      error: string;
    };

export const makeId = (): string => Math.random().toString(36).slice(2, 10);

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map(p => ({
      ...p,
      hand: [...p.hand],
      vault: p.vault.map(b => [...b]),
    })),
    sourceDeck: [...state.sourceDeck],
    ramBlocks: state.ramBlocks.map(b => ({ id: b.id, cards: [...b.cards] })),
    removed: [...state.removed],
    toggledThisTurn: new Set(state.toggledThisTurn),
  };
}

export function createDeck(deckSizePerBit = 24): Card[] {
  const cards: Card[] = [];
  const effects: CardEffect[] = [
    { type: "gc_collect" },
    { type: "load" },
    { type: "ddos" },
    { type: "social_engineering" },
    { type: "leak" },
  ];
  const total = deckSizePerBit * 2;
  for (let i = 0; i < total; i++) {
    const bit: Bit = i % 2 === 0 ? 0 : 1;
    const id = makeId();
    // randomly assign an effect at a light density (~20%)
    const hasEffect = Math.random() < 0.2;
    const effect = hasEffect ? effects[Math.floor(Math.random() * effects.length)]! : null;
    cards.push({ id, bit, effect });
  }
  // shuffle
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = cards[i]!;
    cards[i] = cards[j]!;
    cards[j] = tmp;
  }
  return cards;
}

export function createInitialRamBlocks(deck: Card[], count: number): RamBlock[] {
  const blocks: RamBlock[] = [];
  for (let i = 0; i < count && deck.length > 0; i++) {
    const card = deck.pop()!;
    blocks.push({ id: makeId(), cards: [card] });
  }
  return blocks;
}

export function createGame(players: { id: string; name: string; }[], deck?: Card[], config?: Partial<GameConfig>): GameState {
  const fullConfig: GameConfig = {
    numInitialHandCards: 4,
    numInitialRamBlocks: 3,
    ...config,
  };

  const source = deck ? [...deck] : createDeck();
  const rules: RulesState = {
    semaphore: "default",
    input: "default",
    transfer: "default",
    ram: "default",
    branching: "default",
    star: "default",
  };
  const state: GameState = {
    players: players.map(p => ({ id: p.id, name: p.name, hand: [], vault: [] })),
    currentPlayerIndex: 0,
    rules,
    sourceDeck: source,
    ramBlocks: [],
    removed: [],
    config: fullConfig,
    toggledThisTurn: new Set(),
    hasDiscardedThisTurn: false,
    turn: 1,
  };

  // deal hands
  for (let r = 0; r < fullConfig.numInitialHandCards; r++) {
    for (const player of state.players) {
      const card = state.sourceDeck.pop();
      if (card) player.hand.push(card);
    }
  }
  // initial RAM blocks
  state.ramBlocks = createInitialRamBlocks(state.sourceDeck, fullConfig.numInitialRamBlocks);

  return state;
}

function getCurrentPlayer(state: GameState): Player {
  return state.players[state.currentPlayerIndex]!;
}

export function nextPlayer(state: GameState): void {
  state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
  state.toggledThisTurn.clear();
  state.hasDiscardedThisTurn = false;
  state.turn += 1;
}

export function isGameOver(state: GameState): boolean {
  return state.sourceDeck.length === 0; // When source runs out per rules
}

export function scorePlayer(player: Player): number {
  let score = 0;
  for (const block of player.vault) {
    score += block.length; // 1 per card
    score += 1; // bonus per complete sequence
  }
  return score;
}

export function scores(state: GameState): Record<string, number> {
  const s: Record<string, number> = {};
  for (const p of state.players) s[p.id] = scorePlayer(p);
  return s;
}

export function handBits(hand: Card[]): Bit[] { return hand.map(c => c.bit); }
export function blockBits(block: RamBlock): Bit[] { return block.cards.map(c => c.bit); }

function arraysEqual<T>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function arraysEqualReverse<T>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[b.length - 1 - i]) return false;
  return true;
}

export function checkAndCaptureRamSequences(state: GameState, player: Player): void {
  const hb = handBits(player.hand);
  const captureable: RamBlock[] = [];

  // Branching run allows using the top cards across blocks, but the rule states "can also form using the top cards of each RAM block".
  // We'll interpret as: either standard within-block match OR exactly match the sequence of the current top cards of ALL blocks (in order) or reversed.
  const topAcross: Bit[] = [];
  for (const b of state.ramBlocks) {
    const top = b.cards[b.cards.length - 1];
    if (top) topAcross.push(top.bit);
  }

  for (const block of state.ramBlocks) {
    const bb = blockBits(block);
    if (arraysEqual(hb, bb) || arraysEqualReverse(hb, bb)) {
      captureable.push(block);
    }
  }

  if (state.rules.branching === "run" && topAcross.length > 0) {
    if (arraysEqual(hb, topAcross) || arraysEqualReverse(hb, topAcross)) {
      // capture all blocks as a single vault sequence in order of their tops
      const combined: Card[] = [];
      for (const b of state.ramBlocks) {
        const top = b.cards.pop();
        if (top) combined.push(top);
      }
      if (combined.length > 0) player.vault.push(combined);
      // remove empty blocks
      state.ramBlocks = state.ramBlocks.filter(b => b.cards.length > 0);
      return;
    }
  }

  // If any complete within-block sequences match, capture them (could be multiple? Rule says take that RAM block; assume capture one or more that match exactly now)
  for (const block of captureable) {
    const idx = state.ramBlocks.findIndex(b => b.id === block.id);
    if (idx >= 0) {
      const captured = state.ramBlocks.splice(idx, 1)[0];
      if (captured) player.vault.push([...captured.cards]);
    }
  }
}

function ensureRamBlocksIfEmpty(state: GameState): void {
  if (state.ramBlocks.length === 0 && state.sourceDeck.length > 0) {
    // Draw 3 from source to form 3 new blocks per rules
    for (let i = 0; i < 3 && state.sourceDeck.length > 0; i++) {
      state.ramBlocks.push({ id: makeId(), cards: [state.sourceDeck.pop()!] });
    }
  }
}

function drawFromSource(state: GameState): Card | undefined {
  return state.sourceDeck.pop();
}

function drawFromOtherEndPlayer(state: GameState, exceptPlayerId: string): { fromPlayerId: string; card: Card; from: Direction; } | undefined {
  // Choose first candidate who has a card available; ties arbitrary. In UI, player selects.
  const other = state.players.find(p => p.id !== exceptPlayerId && p.hand.length > 0);
  if (!other) return undefined;
  const takeFrom: Direction = Math.random() < 0.5 ? "left" : "right";
  const card = takeFrom === "left" ? other.hand.shift()! : other.hand.pop()!;
  return { fromPlayerId: other.id, card, from: takeFrom };
}

export interface ApplyDiscardParams {
  playerId: string;
  discardFrom: Direction; // which end to discard if needed
  placeDrawn: Direction | number; // where to place drawn card: left/right for ends, or index for anywhere (semaphore run)
  ramBlockId?: string; // which RAM block to discard into (if RAM default)
  // options for card effects requiring choices
  ddosTargets?: { toPlayerId: string; toEnd: Direction; count: number; };
  socialGivebacks?: { [playerId: string]: { cardIndexInHand: number; toEnd: Direction; } };
}

export function canToggleRule(current: RuleMode, desired: RuleMode): boolean {
  return current !== desired;
}

export function toggleRule(state: GameState, rule: keyof RulesState, desired: RuleMode): boolean {
  if (!canToggleRule(state.rules[rule], desired)) return false;
  state.rules[rule] = desired;
  state.toggledThisTurn.add(rule);
  return true;
}

function applyNumeric(state: GameState, value: number): number {
  return state.rules.star === "run" ? value * 2 : value;
}

export function applyDiscardAndEffect(state: GameState, params: ApplyDiscardParams): ActionResult {
  const player = state.players.find(p => p.id === params.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const current = getCurrentPlayer(state);
  if (current.id !== player.id) return { ok: false, error: "Not your turn" };
  if (state.hasDiscardedThisTurn) return { ok: false, error: "Already discarded this turn" };
  if (player.hand.length === 0) return { ok: false, error: "Hand empty" };

  const discarded = params.discardFrom === "left" ? player.hand.shift()! : player.hand.pop()!;

  // Determine rule toggle: discarding 1 activates one rule; discarding 0 resets a rule. If no eligible rules, skip.
  const desired: RuleMode = discarded.bit === 1 ? "run" : "default";
  const candidates = (Object.keys(state.rules) as (keyof RulesState)[]).filter(r => canToggleRule(state.rules[r], desired));
  if (candidates.length > 0) {
    // Choose first available by default; UI should allow selection. Avoid re-toggling same rule more than once per turn? Rules say can't re-toggle if already in that state.
    const ruleToToggle = candidates[0]!;
    toggleRule(state, ruleToToggle, desired);
  }

  // Place discarded to RAM or removed per RAM rule
  let placedBlockId: string | null = null;
  if (state.rules.ram === "default") {
    let block: RamBlock | undefined;
    if (params.ramBlockId) block = state.ramBlocks.find(b => b.id === params.ramBlockId);
    if (!block && state.ramBlocks.length > 0) block = state.ramBlocks[0];
    if (!block) {
      // if no block exists, start new with discarded (like implicit load)
      block = { id: makeId(), cards: [] };
      state.ramBlocks.push(block);
    }
    block.cards.push(discarded);
    placedBlockId = block.id;
  } else {
    state.removed.push(discarded);
  }

  // Apply immediate draw/discard pattern per Semaphore
  if (state.rules.semaphore === "default") {
    // Draw 1, add to one end, discard opposite end to a RAM block
    const drawn = drawPerTransfer(state, player.id);
    if (drawn) {
      if (params.placeDrawn === "left") player.hand.unshift(drawn);
      else if (params.placeDrawn === "right") player.hand.push(drawn);
      else {
        // placeDrawn number is invalid in default mode; fallback to right
        player.hand.push(drawn);
      }
    }
    // discard opposite end
    const opposite: Direction = params.placeDrawn === "left" ? "right" : "left";
    if (player.hand.length > 0) {
      const d2 = opposite === "left" ? player.hand.shift()! : player.hand.pop()!;
      if (state.rules.ram === "default") {
        const block = state.ramBlocks[0] ?? (state.ramBlocks[0] = { id: makeId(), cards: [] });
        block.cards.push(d2);
      } else {
        state.removed.push(d2);
      }
    }
  } else {
    // run: Draw 1, place anywhere. If not on an end, discard 2 adjacent cards to a RAM block
    const drawn = drawPerTransfer(state, player.id);
    if (drawn) {
      if (typeof params.placeDrawn === "number") {
        const idx = Math.max(0, Math.min(player.hand.length, params.placeDrawn));
        player.hand.splice(idx, 0, drawn);
        if (idx > 0 && idx < player.hand.length - 1) {
          // Not on an end -> discard 2 adjacent cards to RAM
          if (player.hand.length >= 2) {
            // Choose the two cards adjacent to inserted one: at idx-1 and idx+1 (after insertion)
            const leftIdx = idx - 1;
            const rightIdx = idx + 1;
            const leftCard = player.hand.splice(leftIdx, 1)[0];
            // After removing left, the right index shifts by -1
            const rightCard = player.hand.splice(rightIdx - 1, 1)[0];
            if (leftCard && rightCard) {
              if (state.rules.ram === "default") {
                const firstBlock = state.ramBlocks[0];
                const block = firstBlock ?? (state.ramBlocks[0] = { id: makeId(), cards: [] });
                block.cards.push(leftCard, rightCard);
              } else {
                state.removed.push(leftCard, rightCard);
              }
            }
          }
        }
      } else {
        // placed on an end
        if (params.placeDrawn === "left") player.hand.unshift(drawn);
        else player.hand.push(drawn);
      }
    }
  }

  // Apply card effect of the discarded card (mandatory if Input default)
  const mustApplyEffect = state.rules.input === "default";
  if (discarded.effect) {
    // optional path would allow skip; here assume auto-apply if provided by params; for engine baseline, always apply if provided
    applyCardEffect(state, player, discarded, params);
  }

  // Check captures
  checkAndCaptureRamSequences(state, player);
  ensureRamBlocksIfEmpty(state);

  // one discard per turn
  state.hasDiscardedThisTurn = true;

  return { ok: true, state };
}

function drawPerTransfer(state: GameState, playerId: string): Card | undefined {
  if (state.rules.transfer === "default") return drawFromSource(state);
  const res = drawFromOtherEndPlayer(state, playerId);
  return res?.card ?? drawFromSource(state);
}

function takeFromEachOtherPlayers(state: GameState, player: Player): Card[] {
  const taken: Card[] = [];
  for (const p of state.players) {
    if (p.id === player.id) continue;
    if (p.hand.length > 0) {
      // take from a random end; UI should pick
      const fromLeft = Math.random() < 0.5;
      const card = fromLeft ? p.hand.shift()! : p.hand.pop()!;
      taken.push(card);
    }
  }
  return taken;
}

export function applyCardEffect(state: GameState, player: Player, discarded: Card, params: ApplyDiscardParams): void {
  const n2 = applyNumeric(state, 2);
  switch (discarded.effect?.type) {
    case "gc_collect": {
      // remove 2 cards from any RAM discard permanently
      for (let k = 0; k < n2; k++) {
        const block = state.ramBlocks.find(b => b.cards.length > 0);
        if (!block) break;
        const removed = block.cards.pop();
        if (removed) state.removed.push(removed);
      }
      break;
    }
    case "load": {
      // starts a new RAM block with this card (the discarded card) under RAM Default
      if (state.rules.ram === "default") {
        // remove from any existing block it was placed into this step
        for (const b of state.ramBlocks) {
          const i = b.cards.findIndex(c => c.id === discarded.id);
          if (i >= 0) {
            b.cards.splice(i, 1);
            break;
          }
        }
        state.ramBlocks.push({ id: makeId(), cards: [discarded] });
      }
      break;
    }
    case "ddos": {
      const moveCount = Math.min(player.hand.length, applyNumeric(state, 2));
      const count = params.ddosTargets?.count ?? moveCount;
      const toPlayerId = params.ddosTargets?.toPlayerId ?? state.players.find(p => p.id !== player.id)?.id;
      const toEnd = params.ddosTargets?.toEnd ?? (Math.random() < 0.5 ? "left" : "right");
      const toPlayer = state.players.find(p => p.id === toPlayerId);
      if (toPlayer && count > 0) {
        const moved: Card[] = [];
        for (let i = 0; i < Math.min(count, 2); i++) {
          // move from player's hand: use rightmost by default
          const c = player.hand.pop();
          if (!c) break;
          moved.push(c);
        }
        for (const c of moved) {
          if (toEnd === "left") toPlayer.hand.unshift(c);
          else toPlayer.hand.push(c);
        }
        // then draw same number from source/transfer
        for (let i = 0; i < moved.length; i++) {
          const d = drawPerTransfer(state, player.id);
          if (d) player.hand.push(d);
        }
      }
      break;
    }
    case "social_engineering": {
      takeFromEachOtherPlayers(state, player);
      // give 1 back to each, if possible
      for (const p of state.players) {
        if (p.id === player.id) continue;
        const give = player.hand.pop();
        if (!give) break;
        const toEnd = params.socialGivebacks?.[p.id]?.toEnd ?? (Math.random() < 0.5 ? "left" : "right");
        if (toEnd === "left") p.hand.unshift(give);
        else p.hand.push(give);
      }
      break;
    }
    case "leak": {
      // discard all your cards with the same number; effects apply if Input default
      const bit = discarded.bit;
      const matchingIndexes: number[] = [];
      for (let i = 0; i < player.hand.length; i++) {
        const h = player.hand[i];
        if (h && h.bit === bit) matchingIndexes.push(i);
      }
      // discard from the end to preserve indexes removal
      for (let i = matchingIndexes.length - 1; i >= 0; i--) {
        const idx = matchingIndexes[i]!;
        const c = player.hand.splice(idx, 1)[0];
        if (!c) continue;
        if (state.rules.ram === "default") {
          const block = state.ramBlocks[0] ?? (state.ramBlocks[0] = { id: makeId(), cards: [] });
          block.cards.push(c);
        } else {
          state.removed.push(c);
        }
        if (state.rules.input === "default" && c.effect) {
          // cascade effect apply
          applyCardEffect(state, player, c, params);
        }
      }
      break;
    }
    default: break;
  }
}

