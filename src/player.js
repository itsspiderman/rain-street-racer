// The player's own name and age.
//
// They are asked for once, on the first time the game is opened, and kept on the
// device alone: nothing of them leaves it. A player who has been here before is
// not asked again, and the options over the race let them change what they gave.

const KEY = 'rain-street-racer.player';

// What the game takes: a name of up to fifteen letters, and an age from three to a
// hundred. The two screens that ask for them read the same numbers.
export const PROFILE = { nameLength: 15, ageFrom: 3, ageTo: 100 };

/// The player's name and age, or null the first time the game is opened.
export function getPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved.name === 'string' && saved.name) {
      const age = Number(saved.age);
      if (Number.isInteger(age) && age >= PROFILE.ageFrom && age <= PROFILE.ageTo) {
        return { name: saved.name.slice(0, PROFILE.nameLength), age };
      }
    }
  } catch {
    // A blocked store, or a value left by an older build: ask again.
  }
  return null;
}

/// Keeps the player's name and age on the device, and says whether the game
/// takes them: a name is needed, and an age within what it asks for.
export function savePlayer(name, age) {
  const trimmed = String(name).trim().slice(0, PROFILE.nameLength);
  if (!trimmed) return false;
  if (!Number.isInteger(age) || age < PROFILE.ageFrom || age > PROFILE.ageTo) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ name: trimmed, age }));
  } catch {
    // A blocked store still lets the game run with them while the page is open.
  }
  return true;
}
