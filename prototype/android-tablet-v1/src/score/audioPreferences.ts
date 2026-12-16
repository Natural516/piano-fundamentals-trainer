import { Preferences } from '@capacitor/preferences'

const midiSoundPreference = 'pft.audio.midiPiano'
export const pianoAudioPreferences = {
  async readMidiSound() { return (await Preferences.get({key:midiSoundPreference})).value === 'true' },
  async writeMidiSound(enabled: boolean) { await Preferences.set({key:midiSoundPreference,value:String(enabled)}) }
}
