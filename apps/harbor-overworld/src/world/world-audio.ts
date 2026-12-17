import { CATHEDRAL } from './cathedral';
import type { View } from './movement';
import { HIT_LINES } from './presence-protocol';

// Each partial has its own attack and decay, with no looping sources.
function tone(
  audio: AudioContext,
  start: number,
  frequency: number,
  volume: number,
  attack: number,
  hold: number,
  decay: number,
) {
  const pipe = audio.createOscillator();
  const level = audio.createGain();
  pipe.frequency.value = frequency;
  const release = start + attack + hold;
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(volume, start + attack);
  level.gain.setValueAtTime(volume, release);
  level.gain.exponentialRampToValueAtTime(0.00001, release + decay);
  pipe.connect(level).connect(audio.destination);
  pipe.start(start);
  pipe.stop(release + decay);
}

function bells(audio: AudioContext) {
  // The two towers answer one another a fifth apart. The low hum rings
  // on after the brighter, inharmonic partials have died away.
  for (const [hz, delay] of [
    [293.66, 0],
    [196, 1.46],
  ]) {
    const start = audio.currentTime + delay;
    for (const [ratio, volume, decay] of [
      [0.5, 0.024, 7],
      [1, 0.043, 6],
      [1.196, 0.018, 4.6],
      [1.51, 0.012, 3.7],
      [2, 0.019, 3.1],
      [2.74, 0.01, 1.6],
      [4.1, 0.006, 0.75],
    ])
      tone(audio, start, hz * ratio, volume, 0.009, 0, decay);
  }
}

function organ(audio: AudioContext) {
  // A short plagal cadence over a sustained pedal note.
  const now = audio.currentTime;
  tone(audio, now, 98, 0.034, 0.18, 4.7, 3.3);
  for (const [delay, hold, chord] of [
    [0, 1.22, [196, 246.94, 293.66, 392]],
    [1.35, 1.22, [164.81, 261.63, 329.63, 440]],
    [2.7, 2, [196, 246.94, 293.66, 392]],
  ] as const) {
    for (const hz of chord) {
      tone(audio, now + delay, hz, 0.02, 0.13, hold, 2.8);
      tone(audio, now + delay, hz * 2.002, 0.006, 0.09, hold, 2.4);
      tone(audio, now + delay, hz * 3, 0.003, 0.07, hold, 1.8);
    }
  }
}

export function createWorldAudio(onBlocked: (blocked: boolean) => void) {
  let context: AudioContext | undefined;
  let resuming: Promise<void> | undefined;
  const clips = new Map<string, Promise<AudioBuffer | undefined>>();
  let water = false;
  let waterGain: GainNode | undefined;
  let waterLoading = false;
  let heardBells = false;
  let heardOrgan = false;

  function load(audio: AudioContext, name: string) {
    const cached = clips.get(name);
    if (cached) return cached;
    const clip = (async () => {
      try {
        const response = await fetch(`/sounds/${name}.mp3`);
        if (response.ok)
          return await audio.decodeAudioData(await response.arrayBuffer());
      } catch {
        // A subsequent play can retry a failed audio request.
      }
      clips.delete(name);
    })();
    clips.set(name, clip);
    return clip;
  }

  function syncWater() {
    const audio = context;
    if (audio?.state !== 'running') return;
    if (waterGain) {
      waterGain.gain.setTargetAtTime(water ? 0.25 : 0, audio.currentTime, 0.14);
    } else if (water && !waterLoading) {
      waterLoading = true;
      void load(audio, 'shark-water').then((buffer) => {
        waterLoading = false;
        if (!buffer || audio.state !== 'running') return;
        const source = audio.createBufferSource();
        const gain = audio.createGain();
        source.buffer = buffer;
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain).connect(audio.destination);
        source.start();
        waterGain = gain;
        syncWater();
      });
    }
  }

  function update() {
    if (!context) return;
    onBlocked(context.state !== 'running');
    syncWater();
  }

  function unlock() {
    if (!globalThis.AudioContext) return;
    if (!context) {
      context = new AudioContext();
      context.addEventListener('statechange', update);
      void load(context, 'gunshot');
      void load(context, 'pope-lightning');
      void load(context, 'plane-crash');
      void load(context, 'shark-scream');
      for (const index of HIT_LINES.keys()) void load(context, `hit-${index}`);
    }
    update();
    if (context.state !== 'running') {
      // A new gesture must be able to retry even if autoplay left a resume pending.
      const attempt = context.resume().catch(() => {});
      resuming = attempt;
      void attempt.then(() => {
        if (resuming === attempt) resuming = undefined;
        update();
      });
    }
  }

  function play(name: string, volume: number, delay = 0) {
    const audio = context;
    if (!audio || (audio.state !== 'running' && !resuming)) return;
    const receivedAt = performance.now();
    const when = audio.currentTime + delay;
    const ready = audio.state === 'running' ? undefined : resuming;
    void Promise.all([load(audio, name), ready]).then(([buffer]) => {
      if (
        !buffer ||
        audio.state !== 'running' ||
        performance.now() - receivedAt > 1500
      )
        return;
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain).connect(audio.destination);
      source.start(Math.max(when, audio.currentTime));
    });
  }

  return {
    unlock,
    visitCathedral(view: View) {
      if (context?.state !== 'running') return;
      const d = CATHEDRAL.x - view.x;
      const south = view.z - CATHEDRAL.z;
      // Rearm only after leaving the precinct, so pacing around the
      // entrance or organ bench never retriggers a sound.
      if (d < -25 || d > 46 || Math.abs(south) > 24) {
        heardBells = heardOrgan = false;
        return;
      }
      if (Math.abs(view.y - CATHEDRAL.y) > 4) return;
      if (d >= 0) heardBells = true;
      if (!heardBells && d > -16 && Math.abs(south) < 6) {
        heardBells = true;
        bells(context);
      }
      if (!heardOrgan && south > 9.5 && south < 16 && Math.abs(d - 27) < 3) {
        heardOrgan = true;
        organ(context);
      }
    },
    playPlaneCrash() {
      play('plane-crash', 0.85);
    },
    setSharkInWater(active: boolean) {
      if (water === active) return;
      water = active;
      syncWater();
    },
    playShot(line?: number, sharkHit = false, popeHit = false) {
      play('gunshot', popeHit ? 0.48 : 0.85);
      if (popeHit) play('pope-lightning', 0.9);
      else if (sharkHit) play('shark-scream', 0.85, 0.12);
      else if (line !== undefined) play(`hit-${line}`, 0.8, 0.16);
    },
  };
}
