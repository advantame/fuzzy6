import chars from 'virtual:chars/talks/guide';
import cover from './scenes/cover.js';
import beats from './scenes/beats.js';
import back from './scenes/back.js';
import mix from './scenes/mix.js';
import words from './scenes/words.js';
import keys from './scenes/keys.js';
import make from './scenes/make.js';

// ASCII is not in `chars`; list it so the Latin files load before the first frame.
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

export default {
  fonts: [
    { family: 'IBM Plex Sans JP', weight: 400, chars: chars + ascii },
    { family: 'IBM Plex Sans JP', weight: 700, chars: chars + ascii },
    { family: 'IBM Plex Mono', weight: 500, chars: ascii + '…' },
  ],
  scenes: [cover, beats, back, mix, words, keys, make],
};
