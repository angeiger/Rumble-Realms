/**
 * Big, reproducible battles for the performance harness: both armies hold every card at the
 * highest level with all upgrades active (a very late round), set up by the engine itself.
 */
import {
  ALL_UPGRADES_MASK,
  CARD_IDS,
  CARDS,
  MAX_LEVEL,
  createMatch,
  entryUnitCount,
  rebuildField,
  type ArmyEntry,
  type BattleState,
  type CardId,
  type PlayerIndex,
} from '@rumble-realms/engine';

/**
 * A battle with about `units` units on the field (half per side), not started yet. `seed` only
 * changes the order in which the cards are added, and thus the mix of the armies.
 */
export function createPerfBattle(units: number, seed: number): BattleState {
  const deck = CARD_IDS.slice(0, 4);
  const all = Object.fromEntries(CARD_IDS.map((c) => [c, ALL_UPGRADES_MASK]));
  const state = createMatch({
    seed,
    players: [
      { deck, levels: {} },
      { deck, levels: {} },
    ],
  });
  state.activeUpgrades = [{ ...all }, { ...all }];
  let nextId = 1;
  for (const player of [0, 1] as PlayerIndex[]) {
    let left = Math.floor(units / 2);
    let missed = 0;
    // Ground and air have 12 rows each, and every rank takes whole rows: big groups are cut to
    // what is left, so that the total is exact.
    for (let i = seed + player * 5; left > 0 && missed < CARD_IDS.length; i++) {
      const card = CARD_IDS[(i * 5) % CARD_IDS.length] as CardId;
      const count = Math.min(left, entryUnitCount(card, ALL_UPGRADES_MASK, 'spawn'));
      const entry: ArmyEntry = {
        player,
        card,
        level: MAX_LEVEL,
        round: 1,
        kind: 'spawn',
        unitIds: [],
      };
      for (let k = 0; k < count; k++) entry.unitIds.push(nextId++);
      state.army.push(entry);
      state.nextUnitId = nextId;
      const lost = rebuildField(state).length;
      if (lost > 0) {
        // No row left for this card: try the next one.
        state.army.pop();
        missed++;
        rebuildField(state);
        continue;
      }
      missed = 0;
      left -= count;
    }
  }
  return state.battle;
}

/** Short description of the armies, for the console. */
export function describeBattle(b: BattleState): string {
  const n = new Map<CardId, number>();
  for (const u of b.units) n.set(u.card, (n.get(u.card) ?? 0) + 1);
  const air = b.units.filter((u) => CARDS[u.card].layer === 1).length;
  return `${b.units.length} units (${air} air): ${[...n].map(([c, k]) => `${k} ${c}`).join(', ')}`;
}
