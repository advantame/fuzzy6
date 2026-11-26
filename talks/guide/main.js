import { createTalk } from '../../src/slides/index.js';
import './fonts.css';
import talk from './talk.js';
import sansLicense from '@fontsource/ibm-plex-sans-jp/LICENSE?raw';
import monoLicense from '@fontsource/ibm-plex-mono/LICENSE?raw';

// The font licences travel with the page, including the single-file build.
for (const license of [sansLicense, monoLicense]) {
  const notice = document.createElement('script');
  notice.type = 'text/plain';
  notice.textContent = license;
  document.head.append(notice);
}
await createTalk(document.querySelector('#talk'), talk);
