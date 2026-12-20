// Preserve exact exporter IDs. Shared display labels describe the expression
// without implying that two rigs use the same animation clip.
const clips = {
  'clip-joy': 'Joy',
  'clip-joy-2': 'Joy 2',
  'clip-niya': 'Grin',
  'clip-cry': 'Crying',
  'clip-be': 'Tongue out',
  'clip-doya-1': 'Smug',
  'clip-jitome': 'Half-lidded',
  'clip-heart-1': 'Heart eyes 1',
  'clip-heart-2': 'Heart eyes 2',
  'clip-wink': 'Wink',
  'clip-kiss': 'Kiss',
  'clip-sexy': 'Sultry',
  'clip-smile1': 'Smile 1',
  'clip-smile-1': 'Smile 1',
  'clip-smile2': 'Smile 2',
  'clip-smile-2': 'Smile 2',
};
export const expressionLabel = (id) =>
  Object.hasOwn(clips, id) ? clips[id] : id?.replace(/^./, (s) => s.toUpperCase());
