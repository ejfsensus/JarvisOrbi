// Display only. The host calls this with a closed enum and a pause flag.
// No Tauri APIs, network requests, gesture handlers or outbound bridge.
(() => {
  const clips = {
    Setup:'resting', Offline:'resting', Failed:'resting', Listening:'listening',
    Transcribing:'transcribing', Thinking:'thinking', Working:'working', Searching:'searching',
    Speaking:'speaking', Writing:'composing', Success:'success', Idle:'idle', Resting:'resting',
    Waiting:'waiting',
  };
  const disc = document.getElementById('disc');
  const label = document.getElementById('label');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let player, phase = 'Idle', paused = true, timeout;
  function remove() {
    clearTimeout(timeout);
    if (player) player.remove();
    player = null;
  }
  function render() {
    const clip = clips[phase];
    label.textContent = ['Resting','Idle'].includes(phase) ? '' : phase;
    disc.style.backgroundImage = 'url("media/' + clip + '.webp")';
    if (paused || reduced.matches || document.hidden || ['Setup','Offline','Failed'].includes(phase)
        || !Object.hasOwn || !customElements.get('orbi-player') || !Element.prototype.animate) {
      remove();
      return;
    }
    if (!player) {
      player = document.createElement('orbi-player');
      player.style.cssText = 'width:100%;height:100%;--orbi-lift:0%';
      player.addEventListener('orberror', remove);
    }
    player.toggleAttribute('once', ['thinking','working','success'].includes(clip));
    player.setAttribute('state', clip);
    if (!player.isConnected) disc.appendChild(player);
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      const video = player && player.shadowRoot.querySelector('video:last-child');
      if (player && !player.hasAttribute('data-playing') && !(video && video.ended)) remove();
    }, 5000);
  }
  window.updateOrbi = (next, hold) => {
    phase = next;
    paused = hold;
    render();
  };
  reduced.addListener(render);
  document.addEventListener('visibilitychange', render);
  render();
})();
