import { Buffer } from 'node:buffer';

const generatedTracks = [
  { id: '1', title: 'Sunny Side Loop', artist: 'TuneMe Generator', bpm: 112, root: 60, scale: [0, 2, 4, 7, 9], seed: 104729, brightness: 0.42 },
  { id: '2', title: 'Paper Plane Parade', artist: 'TuneMe Generator', bpm: 102, root: 62, scale: [0, 2, 4, 7, 9], seed: 130363, brightness: 0.3 },
  { id: '3', title: 'Tiny Dance Break', artist: 'TuneMe Generator', bpm: 128, root: 65, scale: [0, 2, 4, 5, 7, 9, 10], seed: 155921, brightness: 0.66 },
  { id: '4', title: 'Sunday Sunrise', artist: 'TuneMe Generator', bpm: 88, root: 57, scale: [0, 2, 4, 7, 9], seed: 181081, brightness: 0.2 },
  { id: '5', title: 'Dialtone Disco', artist: 'TuneMe Generator', bpm: 122, root: 60, scale: [0, 3, 5, 7, 10], seed: 205759, brightness: 0.55 },
  { id: '6', title: 'Rubberduck Rocket', artist: 'TuneMe Generator', bpm: 136, root: 67, scale: [0, 2, 4, 7, 9], seed: 230003, brightness: 0.8 },
  { id: '7', title: 'Bouncy Spring', artist: 'TuneMe Generator', bpm: 118, root: 72, scale: [0, 2, 4, 7, 9], seed: 253101, brightness: 0.74, kind: 'sound' },
  { id: '8', title: 'Doodle Pop', artist: 'TuneMe Generator', bpm: 126, root: 65, scale: [0, 2, 4, 7, 9], seed: 277777, brightness: 0.9, kind: 'sound' },
];
const standardRing = {
  id: 'standard',
  title: 'Standard TuneMe Ring',
  artist: 'TuneMe',
  bpm: 96,
  root: 60,
  scale: [0, 2, 4, 7, 9],
  seed: 786433,
  brightness: 0.12,
};

export function listGeneratedTracks() {
  return generatedTracks.map((track) => ({
    id: track.id,
    title: track.title,
    artist: track.artist,
    group: track.kind === 'sound' ? 'Generated sounds' : 'Generated demos',
    kind: track.kind || 'song',
    bpm: track.bpm,
    attribution: 'Procedurally generated original demo audio for app testing.',
  }));
}

function randomFor(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function midiFrequency(note) {
  return 440 * (2 ** ((note - 69) / 12));
}

function melodyFor(track) {
  const random = randomFor(track.seed);
  const melody = [];
  let degree = 2;
  for (let step = 0; step < 32; step += 1) {
    const shouldRest = random() < 0.16;
    const movement = random();
    const change = movement < 0.22 ? -2 : movement < 0.51 ? -1 : movement < 0.77 ? 0 : movement < 0.96 ? 1 : 2;
    degree = (degree + change + track.scale.length * 2) % track.scale.length;
    if (shouldRest) continue;
    const bar = Math.floor(step / 8);
    const chordDegree = [0, 3, 4, 2][bar];
    const noteDegree = (degree + chordDegree) % track.scale.length;
    const octave = random() < 0.2 ? 12 : 0;
    melody.push({
      step,
      note: track.root + 12 + track.scale[noteDegree] + octave,
      length: random() < 0.22 ? 0.85 : 0.68,
    });
  }
  return melody;
}

function wave(note, seconds, brightness) {
  const phase = 2 * Math.PI * midiFrequency(note) * seconds;
  return (Math.sin(phase)
    + Math.sin(phase * 2) * brightness * 0.22
    + Math.sin(phase * 3) * brightness * 0.07) / 1.29;
}

function createTrack(track) {
  const sampleRate = 22050;
  const beats = 16;
  const secondsPerBeat = 60 / track.bpm;
  const duration = beats * secondsPerBeat;
  const sampleCount = Math.ceil(sampleRate * duration);
  const melody = melodyFor(track);
  const melodyByStep = new Map(melody.map((event) => [event.step, event]));
  const progression = [0, 3, 4, 2];
  const chordVoicing = progression.map((degree) => {
    const root = track.root + track.scale[degree % track.scale.length];
    return [
      root + 12,
      root + 12 + track.scale[(degree + 2) % track.scale.length],
      root + 12 + track.scale[(degree + 4) % track.scale.length],
    ];
  });
  const pcm = Buffer.alloc(sampleCount * 2);

  for (let sample = 0; sample < sampleCount; sample += 1) {
    const time = sample / sampleRate;
    const beat = time / secondsPerBeat;
    const bar = Math.min(3, Math.floor(beat / 4));
    const beatInBar = beat - bar * 4;
    const halfBeatStep = Math.floor(beat * 2);
    const currentMelody = melodyByStep.get(halfBeatStep);
    let mix = 0;

    if (currentMelody) {
      const noteTime = (beat - currentMelody.step / 2) * secondsPerBeat;
      const noteDuration = currentMelody.length * secondsPerBeat;
      const envelope = Math.min(1, noteTime / 0.018) * Math.max(0, 1 - noteTime / noteDuration);
      mix += wave(currentMelody.note, noteTime, track.brightness) * envelope * 0.38;
    }

    const chordEnvelope = Math.min(1, beatInBar / 0.55) * Math.max(0, 1 - beatInBar / 4.35);
    for (const note of chordVoicing[bar]) {
      mix += wave(note, time, track.brightness * 0.35) * chordEnvelope * 0.105;
    }

    const beatInLoop = beat % 4;
    const bassBeat = Math.floor(beatInLoop);
    if (beatInLoop < 0.34 && (bassBeat === 0 || bassBeat === 2)) {
      const bassTime = (beatInLoop - bassBeat) * secondsPerBeat;
      const bassNote = chordVoicing[bar][0] - 24;
      mix += Math.sin(2 * Math.PI * midiFrequency(bassNote) * bassTime) * Math.exp(-7 * bassTime) * 0.27;
    }

    if ((beatInLoop < 0.17 && (bassBeat === 0 || bassBeat === 2))) {
      const drumTime = beatInLoop * secondsPerBeat;
      const kickFrequency = 105 - 50 * Math.min(1, drumTime / 0.12);
      mix += Math.sin(2 * Math.PI * kickFrequency * drumTime) * Math.exp(-22 * drumTime) * 0.16;
    }
    if (beatInLoop >= 1 && beatInLoop < 1.16 || beatInLoop >= 3 && beatInLoop < 3.16) {
      const snareTime = (beatInLoop % 1) * secondsPerBeat;
      mix += (Math.sin(2 * Math.PI * 185 * snareTime) + Math.sin(2 * Math.PI * 1270 * snareTime) * 0.35)
        * Math.exp(-19 * snareTime) * 0.075;
    }
    const eighthBeat = (beat * 2) % 1;
    if (eighthBeat < 0.08) {
      const hatTime = eighthBeat * secondsPerBeat;
      mix += Math.sin(2 * Math.PI * (6100 + track.seed % 900) * hatTime)
        * Math.exp(-65 * hatTime) * 0.023;
    }

    const fade = Math.min(1, time / 0.07, (duration - time) / 0.12);
    const pcmValue = Math.max(-1, Math.min(1, mix * Math.max(0, fade)));
    pcm.writeInt16LE(Math.round(pcmValue * 32767), sample * 2);
  }

  const wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
}

const trackCache = new Map();

export function getGeneratedTrackWav(trackId) {
  const track = trackId === standardRing.id
    ? standardRing
    : generatedTracks.find((entry) => entry.id === trackId);
  if (!track) return null;
  if (!trackCache.has(trackId)) trackCache.set(trackId, createTrack(track));
  return trackCache.get(trackId);
}
