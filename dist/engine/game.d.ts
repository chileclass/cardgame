export type Bit = 0 | 1;
export type CardEffect = {
    type: "gc_collect";
} | {
    type: "load";
} | {
    type: "ddos";
} | {
    type: "social_engineering";
} | {
    type: "leak";
};
export interface Card {
    id: string;
    bit: Bit;
    effect: CardEffect | null;
}
export interface Player {
    id: string;
    name: string;
    hand: Card[];
    vault: Card[][];
}
export type RuleMode = "default" | "run";
export interface RulesState {
    semaphore: RuleMode;
    input: RuleMode;
    transfer: RuleMode;
    ram: RuleMode;
    branching: RuleMode;
    star: RuleMode;
}
export interface GameConfig {
    numInitialHandCards: number;
    numInitialRamBlocks: number;
}
export interface RamBlock {
    id: string;
    cards: Card[];
}
export interface GameState {
    players: Player[];
    currentPlayerIndex: number;
    rules: RulesState;
    sourceDeck: Card[];
    ramBlocks: RamBlock[];
    removed: Card[];
    config: GameConfig;
    toggledThisTurn: Set<keyof RulesState>;
    hasDiscardedThisTurn: boolean;
    turn: number;
}
export type Direction = "left" | "right";
export type ActionResult<T = unknown> = {
    ok: true;
    state: GameState;
    data?: T;
} | {
    ok: false;
    error: string;
};
export declare const makeId: () => string;
export declare function cloneState(state: GameState): GameState;
export declare function createDeck(deckSizePerBit?: number): Card[];
export declare function createInitialRamBlocks(deck: Card[], count: number): RamBlock[];
export declare function createGame(players: {
    id: string;
    name: string;
}[], deck?: Card[], config?: Partial<GameConfig>): GameState;
export declare function nextPlayer(state: GameState): void;
export declare function isGameOver(state: GameState): boolean;
export declare function scorePlayer(player: Player): number;
export declare function scores(state: GameState): Record<string, number>;
export declare function handBits(hand: Card[]): Bit[];
export declare function blockBits(block: RamBlock): Bit[];
export declare function checkAndCaptureRamSequences(state: GameState, player: Player): void;
export interface ApplyDiscardParams {
    playerId: string;
    discardFrom: Direction;
    placeDrawn: Direction | number;
    ramBlockId?: string;
    ddosTargets?: {
        toPlayerId: string;
        toEnd: Direction;
        count: number;
    };
    socialGivebacks?: {
        [playerId: string]: {
            cardIndexInHand: number;
            toEnd: Direction;
        };
    };
}
export declare function canToggleRule(current: RuleMode, desired: RuleMode): boolean;
export declare function toggleRule(state: GameState, rule: keyof RulesState, desired: RuleMode): boolean;
export declare function applyDiscardAndEffect(state: GameState, params: ApplyDiscardParams): ActionResult;
export declare function applyCardEffect(state: GameState, player: Player, discarded: Card, params: ApplyDiscardParams): void;
//# sourceMappingURL=game.d.ts.map