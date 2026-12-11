// Fullscreen and landscape, where the browser allows them. Both need a user gesture,
// so the first tap or key press asks for them. A browser that refuses, or has no
// such call (iOS Safari keeps its own chrome), simply plays on as it is. An app
// installed to the home screen already opens fullscreen from its manifest.

export function enterFullscreenOnFirstGesture() {
  const onGesture = () => {
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    enterFullscreen();
  };
  window.addEventListener('pointerdown', onGesture);
  window.addEventListener('keydown', onGesture);
}

async function enterFullscreen() {
  try {
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) {
      await root.requestFullscreen();
    }
    // The lock only holds while the page is fullscreen, so it comes after.
    await screen.orientation?.lock?.('landscape');
  } catch {
    // Refused or unsupported: the game carries on in the browser.
  }
}
