// Silent Night, in C: each bar is six eighth notes.
type Note = [pitch: number, eighths: number]
const opening: Note[] = [[67, 3], [69, 1], [67, 2]]
const middle: Note[] = [[69, 3], [69, 1], [72, 2]]
const answer: Note[] = [[67, 3], [69, 1], [67, 2]]
const melody: Note[][] = [
  opening, [[64, 6]], opening, [[64, 6]],
  [[74, 4], [74, 2]], [[71, 6]], [[72, 4], [72, 2]], [[67, 6]],
  middle, [[71, 3], [69, 1], [67, 2]], answer, [[64, 6]],
  middle, [[71, 3], [69, 1], [67, 2]], answer, [[64, 6]],
  [[74, 3], [74, 1], [77, 2]], [[74, 3], [71, 1], [67, 2]],
  [[72, 6]], [[76, 6]],
  [[72, 3], [67, 1], [64, 2]], [[67, 3], [65, 1], [62, 2]], [[60, 6]], [],
]
const chords = {
  C: [48, 55, 60, 64], G: [43, 55, 59, 62], F: [41, 53, 57, 60],
  Am: [45, 52, 57, 60], Em: [40, 52, 55, 59],
}
const harmony: (keyof typeof chords)[] = [
  'C', 'C', 'C', 'Am', 'G', 'G', 'C', 'C',
  'F', 'F', 'C', 'C', 'F', 'F', 'C', 'Am',
  'G', 'G', 'C', 'Em', 'C', 'G', 'C', 'C',
]
const eighth = 0.325
type Voice = 'bell' | 'felt' | 'pad'
type ScoreEvent = { beat: number; pitch: number; length: number; voice: Voice; amp: number }

function arrangeScore() {
  const score: ScoreEvent[] = []
  for (const [bar, notes] of melody.entries()) {
    const start = bar * 6
    let offset = 0
    for (const [pitch, length] of notes) {
      score.push({ beat: start + offset, pitch, length: length * eighth, voice: 'bell', amp: offset === 0 ? 0.14 : 0.11 })
      offset += length
    }
    const [bass, fifth, third, high] = chords[harmony[bar]]
    score.push({ beat: start, pitch: bass, length: 1.55, voice: 'felt', amp: 0.115 })
    score.push({ beat: start + 2, pitch: third, length: 0.85, voice: 'felt', amp: 0.055 })
    score.push({ beat: start + 3, pitch: fifth, length: 0.95, voice: 'felt', amp: 0.065 })
    if (bar % 2 === 0) score.push({ beat: start + 5, pitch: high, length: 0.85, voice: 'felt', amp: 0.035 })
    for (const pitch of [fifth, third, high]) {
      score.push({ beat: start, pitch, length: 1.9, voice: 'pad', amp: 0.016 })
    }
  }
  return score.sort((a, b) => a.beat - b.beat)
}

function makeInstrument() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.gain.value = 0.77
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  master.connect(analyser)
  analyser.connect(ctx.destination)

  const hall = ctx.createConvolver()
  const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.35), ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let last = 0
    for (let i = 0; i < samples.length; i++) {
      last = 0.57 * last + 0.43 * (Math.random() * 2 - 1)
      samples[i] = last * Math.exp(-7 * i / samples.length)
    }
  }
  hall.buffer = impulse
  const wet = ctx.createGain()
  wet.gain.value = 0.26
  hall.connect(wet)
  wet.connect(master)

  // A small bank of partials keeps the upper register glassy and the felt keys round.
  const wave = (partials: number[]) => ctx.createPeriodicWave(
    new Float32Array(partials.length + 1), Float32Array.from([0, ...partials]),
  )
  const voices = { bell: wave([1, 0.29, 0.12, 0.27, 0.05, 0.03]), felt: wave([1, 0.31, 0.12, 0.045]), pad: wave([1, 0.18, 0.06]) }
  const playing = new Set<OscillatorNode>()

  function note(time: number, pitch: number, length: number, voice: Voice, amplitude: number) {
    const osc = ctx.createOscillator()
    const envelope = ctx.createGain()
    const attack = voice === 'pad' ? 0.5 : 0.016
    const tail = voice === 'bell' ? 1.35 : 0.65
    const end = time + length + tail
    osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
    osc.setPeriodicWave(voices[voice])
    envelope.gain.setValueAtTime(0.0001, time)
    envelope.gain.exponentialRampToValueAtTime(amplitude, time + attack)
    envelope.gain.exponentialRampToValueAtTime(amplitude * (voice === 'pad' ? 0.8 : 0.24), time + length)
    envelope.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(envelope)
    envelope.connect(master)
    envelope.connect(hall)
    playing.add(osc)
    osc.onended = () => {
      playing.delete(osc)
      osc.disconnect()
      envelope.disconnect()
    }
    osc.start(time)
    osc.stop(end + 0.015)
  }

  return { ctx, analyser, note, silence: () => { for (const osc of playing) osc.stop() } }
}

export function createMusic() {
  const score = arrangeScore()
  const waveform = new Float32Array(512)
  let instrument: ReturnType<typeof makeInstrument> | undefined
  let enabled = false
  let cursor = 0
  let start = 0
  let timer: number | undefined
  const loopDuration = melody.length * 6 * eighth

  function schedule() {
    if (!enabled || !instrument || instrument.ctx.state !== 'running') return
    const now = instrument.ctx.currentTime
    if (now - start > loopDuration) {
      start += Math.floor((now - start) / loopDuration) * loopDuration
      cursor = 0
    }
    while (true) {
      const event = score[cursor]
      const at = start + event.beat * eighth
      if (at > now + 0.19) break
      if (at >= now - 0.025) instrument.note(Math.max(now, at), event.pitch, event.length, event.voice, event.amp)
      if (++cursor === score.length) {
        cursor = 0
        start += loopDuration
      }
    }
  }

  function syncTimer() {
    window.clearInterval(timer)
    if (instrument?.ctx.state === 'running' && enabled && !document.hidden) {
      schedule()
      timer = window.setInterval(schedule, 70)
    }
  }

  async function syncPlayback() {
    if (!instrument) return
    if (enabled && !document.hidden) await instrument.ctx.resume()
    else await instrument.ctx.suspend()
    syncTimer()
  }

  function recover() {
    if (enabled && !document.hidden && instrument?.ctx.state !== 'running') {
      void syncPlayback().catch(() => {})
    }
  }

  function replay() {
    if (!instrument) return
    instrument.silence()
    start = instrument.ctx.currentTime + 0.08
    cursor = 0
    schedule()
  }

  return {
    async setEnabled(value: boolean) {
      if (!instrument && !value) return
      if (!instrument) {
        instrument = makeInstrument()
        start = instrument.ctx.currentTime + 0.08
        instrument.ctx.addEventListener('statechange', syncTimer)
        document.addEventListener('visibilitychange', () => { void syncPlayback().catch(() => {}) })
        window.addEventListener('pageshow', recover)
        window.addEventListener('pointerdown', recover)
        window.addEventListener('keydown', recover)
      }
      enabled = value
      try {
        await syncPlayback()
      } catch (error) {
        enabled = false
        syncTimer()
        throw error
      }
    },
    replay,
    chime() {
      if (!enabled || !instrument || instrument.ctx.state !== 'running' || document.hidden) return
      const now = instrument.ctx.currentTime
      for (const [i, note] of [79, 84, 88, 91].entries()) {
        instrument.note(now + i * 0.105, note, 0.85, 'bell', 0.052 - i * 0.006)
      }
    },
    level() {
      if (!enabled || !instrument || instrument.ctx.state !== 'running' || document.hidden) return 0
      instrument.analyser.getFloatTimeDomainData(waveform)
      let sum = 0
      for (const sample of waveform) sum += sample * sample
      return Math.min(1, 9 * Math.sqrt(sum / waveform.length))
    },
  }
}
