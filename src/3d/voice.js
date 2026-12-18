// Pre-rendered dialogue. All assets are same-origin, with no live TTS endpoint.
export const lines = {
  queen: [
    ['loyalty', 'The corrupted queen has entered. Adjust your expectations downward, or your loyalty upward. Pick one.'],
    ['throne', "I'm ready to claim my throne. Are you prepared to be my loyal subject? [giggles]"],
  ],
  bodycon: [
    ['later', "You did something. I saw. We'll discuss it later."],
    ['questions', 'Onee-san has questions. You have answers. This is not optional.'],
  ],
  bunny: [
    ['claws', 'The ears are decorative. The claws are real.'],
    ['warning', 'Bunny ears, no patience. This is your one warning.'],
  ],
};

export function makeMouth(analyser, { rms, smoothRms, mouthTarget, approach }) {
  const samples = new Float32Array(analyser.fftSize);
  let level = 0, weight = 0;
  return (manager, dt) => {
    analyser.getFloatTimeDomainData(samples);
    level = smoothRms(level, rms(samples));
    weight = approach(weight, mouthTarget(level, .14), 1 - Math.exp(-28 * dt));
    manager?.setValue('aa', weight * .76);
  };
}

export function dialogue(onState) {
  let context, source, request;
  const lipSync = import('https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/src/core/lipsync.js')
    .catch(() => null); // Still play audio if the optional animation is offline.

  function stop() {
    request?.abort();
    request = null;
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
      source = null;
    }
    onState('idle', null);
  }

  async function toggle(clip) {
    if (request) return stop();
    request = new AbortController();
    const { signal } = request;
    onState('loading', null);
    try {
      context ??= new AudioContext();
      await context.resume();
      const response = await fetch('/assets/celeste/' + clip + '.mp3', { signal });
      if (!response.ok) throw new Error('Voice line unavailable');
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      const sync = await lipSync;
      if (signal.aborted) return;
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser).connect(context.destination);
      source.onended = stop;
      source.start();
      onState('playing', sync && makeMouth(analyser, sync));
    } catch {
      if (signal.aborted) return;
      stop();
      onState('error', null);
    }
  }
  return { stop, toggle };
}
