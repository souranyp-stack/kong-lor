import soundtrack from '../public/audio/ride-r5.mp3?url'
import { duration } from './route.ts'

// The soundtrack is a single offline render of this exact ride. Start at
// the current frame after decoding, including any reverb already in flight.
export function installSound(button: HTMLButtonElement, seconds: () => number) {
  let context: AudioContext | undefined
  let loading: Promise<AudioBuffer> | undefined
  let voice: { source: AudioBufferSourceNode; gain: GainNode; origin: number } | undefined
  let generation = 0
  const label = button.querySelector('span')!
  function state(value: 'off' | 'loading' | 'on' | 'retry') {
    label.textContent = { off: 'Sound off', loading: 'Loading…', on: 'Sound on', retry: 'Retry sound' }[value]
    button.setAttribute('aria-pressed', String(value === 'on'))
    button.setAttribute('aria-busy', String(value === 'loading'))
    button.setAttribute('aria-label', value === 'loading' ? 'Cancel sound loading' : 'Sound')
  }
  function fadeOut() {
    if (!voice || !context) return
    const { source, gain } = voice
    voice = undefined
    const t = context.currentTime
    gain.gain.cancelScheduledValues(t)
    gain.gain.setTargetAtTime(0, t, 0.009)
    source.stop(t + 0.065)
  }
  function off() {
    generation++
    fadeOut()
    state('off')
  }
  function start(ctx: AudioContext, buffer: AudioBuffer) {
    const offset = seconds()
    if (offset >= duration || document.hidden) return off()
    const t = ctx.currentTime
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = buffer
    source.connect(gain).connect(ctx.destination)
    gain.gain.setValueAtTime(0, t)
    gain.gain.setTargetAtTime(1, t, 0.028)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      if (voice?.source === source) off()
    }
    fadeOut()
    source.start(t, offset)
    voice = { source, gain, origin: t - offset }
    state('on')
  }
  async function enable() {
    const token = ++generation
    state('loading')
    try {
      const ctx = (context ??= new AudioContext())
      const resumed = ctx.resume()
      loading ??= fetch(soundtrack).then(async (response) => {
        if (!response.ok) throw Error('Soundtrack unavailable')
        return ctx.decodeAudioData(await response.arrayBuffer())
      })
      const [buffer] = await Promise.all([loading, resumed])
      if (token === generation) start(ctx, buffer)
    } catch {
      loading = undefined
      if (token === generation) {
        off()
        state('retry')
      }
    }
  }
  button.addEventListener('click', (event) => {
    if (!event.isTrusted || document.hidden || seconds() >= duration) return
    if (voice || button.getAttribute('aria-busy') === 'true') off()
    else void enable()
  })
  // Explicit opt-in again after leaving the tab. Never resume on focus.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) off()
  })
  window.addEventListener('pagehide', off)
  state('off')
  button.hidden = false
  return () => {
    if (seconds() >= duration) {
      off()
      button.hidden = true
      return
    }
    // The visual clock clamps long frames. Re-anchor only on stalls.
    if (voice && context && Math.abs(context.currentTime - voice.origin - seconds()) > 0.16) {
      const buffer = voice.source.buffer
      if (buffer) start(context, buffer)
    }
  }
}
