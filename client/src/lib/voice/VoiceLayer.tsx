// Upgrade prep (DEC-203): the voice-command layer, owned by lane A. Mounted once in GarageApp and once in
// CustomerApp. Today a stub that renders nothing; lane A fills it in behind GL_VOICE.

export function VoiceLayer(_props: { side: 'mechanic' | 'customer' }): null {
  return null;
}
