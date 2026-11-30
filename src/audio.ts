import type { Sound } from './model'

let context: AudioContext | undefined
const buffers = new Map<string, Promise<AudioBuffer>>()

export async function unlockAudio() {
  context ??= new AudioContext()
  if (context.state === 'suspended') await context.resume()
  return context
}

export async function playSound(sound: Sound, masterVolume: number, allowLoop = true): Promise<() => void> {
  const audio = await unlockAudio()
  let buffer = buffers.get(sound.data)
  if (!buffer) {
    if (buffers.size >= 24) buffers.delete(buffers.keys().next().value!)
    buffer = fetch(sound.data).then(response => response.arrayBuffer()).then(data => audio.decodeAudioData(data))
    buffers.set(sound.data, buffer)
    void buffer.catch(() => { if (buffers.get(sound.data) === buffer) buffers.delete(sound.data) })
  }
  const sample = await buffer
  const source = audio.createBufferSource()
  const gain = audio.createGain()
  const panner = audio.createStereoPanner()
  source.buffer = sample
  source.playbackRate.value = sound.pitch
  source.loop = sound.loop && allowLoop
  gain.gain.value = sound.volume * masterVolume / 100
  panner.pan.value = sound.pan
  source.connect(gain).connect(panner).connect(audio.destination)
  let stopped = false
  source.onended = () => {
    stopped = true
    source.disconnect()
    gain.disconnect()
    panner.disconnect()
  }
  source.start()
  return () => { if (!stopped) source.stop() }
}
