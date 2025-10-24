"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeId = void 0;
exports.cloneState = cloneState;
exports.createDeck = createDeck;
exports.createInitialRamBlocks = createInitialRamBlocks;
exports.createGame = createGame;
exports.nextPlayer = nextPlayer;
exports.isGameOver = isGameOver;
exports.scorePlayer = scorePlayer;
exports.scores = scores;
exports.handBits = handBits;
exports.blockBits = blockBits;
exports.checkAndCaptureRamSequences = checkAndCaptureRamSequences;
exports.canToggleRule = canToggleRule;
exports.toggleRule = toggleRule;
exports.applyDiscardAndEffect = applyDiscardAndEffect;
exports.applyCardEffect = applyCardEffect;
const makeId = () => Math.random().toString(36).slice(2, 10);
exports.makeId = makeId;
function cloneState(state) {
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
function createDeck(deckSizePerBit = 24) {
    const cards = [];
    const effects = [
        { type: "gc_collect" },
        { type: "load" },
        { type: "ddos" },
        { type: "social_engineering" },
        { type: "leak" },
    ];
    const total = deckSizePerBit * 2;
    for (let i = 0; i < total; i++) {
        const bit = i % 2 === 0 ? 0 : 1;
        const id = (0, exports.makeId)();
        // randomly assign an effect at a light density (~20%)
        const hasEffect = Math.random() < 0.2;
        const effect = hasEffect ? effects[Math.floor(Math.random() * effects.length)] : null;
        cards.push({ id, bit, effect });
    }
    // shuffle
    for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = cards[i];
        cards[i] = cards[j];
        cards[j] = tmp;
    }
    return cards;
}
function createInitialRamBlocks(deck, count) {
    const blocks = [];
    for (let i = 0; i < count && deck.length > 0; i++) {
        const card = deck.pop();
        blocks.push({ id: (0, exports.makeId)(), cards: [card] });
    }
    return blocks;
}
function createGame(players, deck, config) {
    const fullConfig = {
        numInitialHandCards: 4,
        numInitialRamBlocks: 3,
        ...config,
    };
    const source = deck ? [...deck] : createDeck();
    const rules = {
        semaphore: "default",
        input: "default",
        transfer: "default",
        ram: "default",
        branching: "default",
        star: "default",
    };
    const state = {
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
            if (card)
                player.hand.push(card);
        }
    }
    // initial RAM blocks
    state.ramBlocks = createInitialRamBlocks(state.sourceDeck, fullConfig.numInitialRamBlocks);
    return state;
}
function getCurrentPlayer(state) {
    return state.players[state.currentPlayerIndex];
}
function nextPlayer(state) {
    state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
    state.toggledThisTurn.clear();
    state.hasDiscardedThisTurn = false;
    state.turn += 1;
}
function isGameOver(state) {
    return state.sourceDeck.length === 0; // When source runs out per rules
}
function scorePlayer(player) {
    let score = 0;
    for (const block of player.vault) {
        score += block.length; // 1 per card
        score += 1; // bonus per complete sequence
    }
    return score;
}
function scores(state) {
    const s = {};
    for (const p of state.players)
        s[p.id] = scorePlayer(p);
    return s;
}
function handBits(hand) { return hand.map(c => c.bit); }
function blockBits(block) { return block.cards.map(c => c.bit); }
function arraysEqual(a, b) {
    if (a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++)
        if (a[i] !== b[i])
            return false;
    return true;
}
function arraysEqualReverse(a, b) {
    if (a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++)
        if (a[i] !== b[b.length - 1 - i])
            return false;
    return true;
}
function checkAndCaptureRamSequences(state, player) {
    const hb = handBits(player.hand);
    const captureable = [];
    // Branching run allows using the top cards across blocks, but the rule states "can also form using the top cards of each RAM block".
    // We'll interpret as: either standard within-block match OR exactly match the sequence of the current top cards of ALL blocks (in order) or reversed.
    const topAcross = [];
    for (const b of state.ramBlocks) {
        const top = b.cards[b.cards.length - 1];
        if (top)
            topAcross.push(top.bit);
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
            const combined = [];
            for (const b of state.ramBlocks) {
                const top = b.cards.pop();
                if (top)
                    combined.push(top);
            }
            if (combined.length > 0)
                player.vault.push(combined);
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
            if (captured)
                player.vault.push([...captured.cards]);
        }
    }
}
function ensureRamBlocksIfEmpty(state) {
    if (state.ramBlocks.length === 0 && state.sourceDeck.length > 0) {
        // Draw 3 from source to form 3 new blocks per rules
        for (let i = 0; i < 3 && state.sourceDeck.length > 0; i++) {
            state.ramBlocks.push({ id: (0, exports.makeId)(), cards: [state.sourceDeck.pop()] });
        }
    }
}
function drawFromSource(state) {
    return state.sourceDeck.pop();
}
function drawFromOtherEndPlayer(state, exceptPlayerId) {
    // Choose first candidate who has a card available; ties arbitrary. In UI, player selects.
    const other = state.players.find(p => p.id !== exceptPlayerId && p.hand.length > 0);
    if (!other)
        return undefined;
    const takeFrom = Math.random() < 0.5 ? "left" : "right";
    const card = takeFrom === "left" ? other.hand.shift() : other.hand.pop();
    return { fromPlayerId: other.id, card, from: takeFrom };
}
function canToggleRule(current, desired) {
    return current !== desired;
}
function toggleRule(state, rule, desired) {
    if (!canToggleRule(state.rules[rule], desired))
        return false;
    state.rules[rule] = desired;
    state.toggledThisTurn.add(rule);
    return true;
}
function applyNumeric(state, value) {
    return state.rules.star === "run" ? value * 2 : value;
}
function applyDiscardAndEffect(state, params) {
    const player = state.players.find(p => p.id === params.playerId);
    if (!player)
        return { ok: false, error: "Player not found" };
    const current = getCurrentPlayer(state);
    if (current.id !== player.id)
        return { ok: false, error: "Not your turn" };
    if (state.hasDiscardedThisTurn)
        return { ok: false, error: "Already discarded this turn" };
    if (player.hand.length === 0)
        return { ok: false, error: "Hand empty" };
    const discarded = params.discardFrom === "left" ? player.hand.shift() : player.hand.pop();
    // Determine rule toggle: discarding 1 activates one rule; discarding 0 resets a rule. If no eligible rules, skip.
    const desired = discarded.bit === 1 ? "run" : "default";
    const candidates = Object.keys(state.rules).filter(r => canToggleRule(state.rules[r], desired));
    if (candidates.length > 0) {
        // Choose first available by default; UI should allow selection. Avoid re-toggling same rule more than once per turn? Rules say can't re-toggle if already in that state.
        const ruleToToggle = candidates[0];
        toggleRule(state, ruleToToggle, desired);
    }
    // Place discarded to RAM or removed per RAM rule
    let placedBlockId = null;
    if (state.rules.ram === "default") {
        let block;
        if (params.ramBlockId)
            block = state.ramBlocks.find(b => b.id === params.ramBlockId);
        if (!block && state.ramBlocks.length > 0)
            block = state.ramBlocks[0];
        if (!block) {
            // if no block exists, start new with discarded (like implicit load)
            block = { id: (0, exports.makeId)(), cards: [] };
            state.ramBlocks.push(block);
        }
        block.cards.push(discarded);
        placedBlockId = block.id;
    }
    else {
        state.removed.push(discarded);
    }
    // Apply immediate draw/discard pattern per Semaphore
    if (state.rules.semaphore === "default") {
        // Draw 1, add to one end, discard opposite end to a RAM block
        const drawn = drawPerTransfer(state, player.id);
        if (drawn) {
            if (params.placeDrawn === "left")
                player.hand.unshift(drawn);
            else if (params.placeDrawn === "right")
                player.hand.push(drawn);
            else {
                // placeDrawn number is invalid in default mode; fallback to right
                player.hand.push(drawn);
            }
        }
        // discard opposite end
        const opposite = params.placeDrawn === "left" ? "right" : "left";
        if (player.hand.length > 0) {
            const d2 = opposite === "left" ? player.hand.shift() : player.hand.pop();
            if (state.rules.ram === "default") {
                const block = state.ramBlocks[0] ?? (state.ramBlocks[0] = { id: (0, exports.makeId)(), cards: [] });
                block.cards.push(d2);
            }
            else {
                state.removed.push(d2);
            }
        }
    }
    else {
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
                                const block = firstBlock ?? (state.ramBlocks[0] = { id: (0, exports.makeId)(), cards: [] });
                                block.cards.push(leftCard, rightCard);
                            }
                            else {
                                state.removed.push(leftCard, rightCard);
                            }
                        }
                    }
                }
            }
            else {
                // placed on an end
                if (params.placeDrawn === "left")
                    player.hand.unshift(drawn);
                else
                    player.hand.push(drawn);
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
function drawPerTransfer(state, playerId) {
    if (state.rules.transfer === "default")
        return drawFromSource(state);
    const res = drawFromOtherEndPlayer(state, playerId);
    return res?.card ?? drawFromSource(state);
}
function takeFromEachOtherPlayers(state, player) {
    const taken = [];
    for (const p of state.players) {
        if (p.id === player.id)
            continue;
        if (p.hand.length > 0) {
            // take from a random end; UI should pick
            const fromLeft = Math.random() < 0.5;
            const card = fromLeft ? p.hand.shift() : p.hand.pop();
            taken.push(card);
        }
    }
    return taken;
}
function applyCardEffect(state, player, discarded, params) {
    const n2 = applyNumeric(state, 2);
    switch (discarded.effect?.type) {
        case "gc_collect": {
            // remove 2 cards from any RAM discard permanently
            for (let k = 0; k < n2; k++) {
                const block = state.ramBlocks.find(b => b.cards.length > 0);
                if (!block)
                    break;
                const removed = block.cards.pop();
                if (removed)
                    state.removed.push(removed);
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
                state.ramBlocks.push({ id: (0, exports.makeId)(), cards: [discarded] });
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
                const moved = [];
                for (let i = 0; i < Math.min(count, 2); i++) {
                    // move from player's hand: use rightmost by default
                    const c = player.hand.pop();
                    if (!c)
                        break;
                    moved.push(c);
                }
                for (const c of moved) {
                    if (toEnd === "left")
                        toPlayer.hand.unshift(c);
                    else
                        toPlayer.hand.push(c);
                }
                // then draw same number from source/transfer
                for (let i = 0; i < moved.length; i++) {
                    const d = drawPerTransfer(state, player.id);
                    if (d)
                        player.hand.push(d);
                }
            }
            break;
        }
        case "social_engineering": {
            takeFromEachOtherPlayers(state, player);
            // give 1 back to each, if possible
            for (const p of state.players) {
                if (p.id === player.id)
                    continue;
                const give = player.hand.pop();
                if (!give)
                    break;
                const toEnd = params.socialGivebacks?.[p.id]?.toEnd ?? (Math.random() < 0.5 ? "left" : "right");
                if (toEnd === "left")
                    p.hand.unshift(give);
                else
                    p.hand.push(give);
            }
            break;
        }
        case "leak": {
            // discard all your cards with the same number; effects apply if Input default
            const bit = discarded.bit;
            const matchingIndexes = [];
            for (let i = 0; i < player.hand.length; i++) {
                const h = player.hand[i];
                if (h && h.bit === bit)
                    matchingIndexes.push(i);
            }
            // discard from the end to preserve indexes removal
            for (let i = matchingIndexes.length - 1; i >= 0; i--) {
                const idx = matchingIndexes[i];
                const c = player.hand.splice(idx, 1)[0];
                if (!c)
                    continue;
                if (state.rules.ram === "default") {
                    const block = state.ramBlocks[0] ?? (state.ramBlocks[0] = { id: (0, exports.makeId)(), cards: [] });
                    block.cards.push(c);
                }
                else {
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
//# sourceMappingURL=game.js.map