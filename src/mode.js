// The two ways the game is raced: against the five rivals, or alone against the
// saved best lap, which the start screen picks beside the Race button.
//
// The choice lasts for as long as the page is open, so a race that is started
// again keeps the way it was raced. Nothing about it is saved.

export const MODES = [
  { id: 'race', name: 'Race' },
  { id: 'time', name: 'Time trial' }
];

let chosen = MODES[0].id;

/// The way the next race is run.
export function chosenMode() {
  return chosen;
}

/// Picks the way the next race is run.
export function chooseMode(id) {
  if (MODES.some((mode) => mode.id === id)) chosen = id;
}
