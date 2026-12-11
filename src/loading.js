// The screen the game opens on, while its own code and the type its readouts use
// are still coming in.
//
// It is plain DOM on purpose: nothing of Three is loaded yet, so the picture — the
// coupe on a wet street under the rain, in the game's own palette — is drawn from
// the shapes the coupe itself is built from. The bar below it never fills on a
// timer: each step of it is a real load, and the small car rides the front of the
// fill, so it only drives as fast as the game really comes in.

const TITLE = 'Rain Street Racer';

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

// The coupe as it is built in the game: a body, a cabin and two wheels. The one
// on the street and the small one riding the bar are the same shape.
function coupe(className) {
  const car = element('div', className);
  car.append(
    element('div', 'cabin'),
    element('div', 'body'),
    element('div', 'wheel left'),
    element('div', 'wheel right')
  );
  return car;
}

/// Builds the loading screen, puts it over the page and hands back the two ways it
/// is used: run() the real loads, and close() it when the game is ready.
export function showLoading() {
  const screen = element('div', 'loading');

  // The picture: a night sky over a wet street, the coupe on it and the rain
  // falling across the whole of it, with the game's name over it.
  const picture = element('div', 'loading-picture');
  picture.append(
    element('div', 'loading-rain'),
    element('div', 'loading-road'),
    coupe('loading-coupe'),
    element('div', 'loading-title', TITLE)
  );

  // The bar: its fill, the small car on it, and the words under it.
  const bar = element('div', 'loading-bar');
  const fill = element('div', 'loading-fill');
  bar.append(fill, coupe('loading-car'));

  const footer = element('div', 'loading-footer');
  footer.append(bar, element('div', 'loading-text', 'Loading...'));

  screen.append(picture, footer);
  document.body.append(screen);

  // Where the front of the fill is, which is where the small car sits.
  const car = bar.lastElementChild;
  const progress = (share) => {
    const percent = Math.round(Math.max(0, Math.min(share, 1)) * 100);
    fill.style.width = `${percent}%`;
    car.style.left = `${percent}%`;
  };
  progress(0);

  return {
    /// Runs the real loads in turn, filling the bar as each one lands. A step's
    /// weight is its share of the whole; a step that can measure its own loading
    /// reports how far into it it has come, so the bar follows the bytes.
    async run(steps) {
      const whole = steps.reduce((sum, step) => sum + (step.weight ?? 1), 0);
      const results = [];
      let done = 0;
      for (const step of steps) {
        const weight = step.weight ?? 1;
        const share = (part = 1) => progress((done + weight * Math.min(part, 1)) / whole);
        results.push(await step.load(share));
        done += weight;
        progress(done / whole);
      }
      return results;
    },

    /// Lets the screen go once the game is drawing behind it: it fades out and
    /// comes out of the page, so nothing of it is left to take a tap meant for
    /// the game.
    close() {
      screen.classList.add('loaded');
      // A transition that never runs must not leave the screen over the game.
      setTimeout(() => screen.remove(), 600);
    }
  };
}
