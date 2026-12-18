// Keep the theme's artwork, 72-hour throttle and timer cleanup. Start it ourselves
// so the skip control is ready in the same frame, even on a slow CDN response.
(async function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  if (!reduceMotion && !root.hasAttribute('data-no-corruption-loading')) {
    root.setAttribute('data-no-corruption-loading', '');
    try {
      const { showCorruptionLoading, cancelLoading } = await import('https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/src/lib/corruption-loading.js');
      // A late download shouldn't take focus from someone already using the page.
      if (document.activeElement && document.activeElement !== document.body) return;
      const mobile = window.matchMedia('(max-width: 768px)').matches;
      const screen = showCorruptionLoading(mobile ? { duration: 1800 } : {});
      if (!screen) return; // Still inside the theme's playback interval.

      // Keep focus on Skip intro while the animation covers the page. The theme
      // removes this dialog with the screen on both cancellation and timeout.
      const controls = document.createElement('dialog');
      controls.className = 'intro-controls';
      controls.setAttribute('aria-label', 'Site intro');
      const skip = document.createElement('button');
      skip.type = 'button';
      skip.className = 'btn';
      skip.textContent = 'Skip intro';
      skip.addEventListener('click', cancelLoading);
      controls.addEventListener('cancel', cancelLoading);
      controls.append(skip);
      screen.append(controls);
      controls.showModal();

      // Top-layer dialogs don't inherit the screen's fade. Release the page as
      // soon as the intro starts fading instead of leaving a floating button.
      screen.addEventListener('transitionstart', event => {
        if (event.target === screen && event.propertyName === 'opacity') {
          controls.close();
          screen.style.pointerEvents = 'none';
        }
      });
    } finally {
      root.removeAttribute('data-no-corruption-loading');
    }
  }
})().catch(() => {
  // The page still works without the optional intro (CDN or storage unavailable).
  window.CorruptionLoading?.cancel();
});
