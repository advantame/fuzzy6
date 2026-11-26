import { createTalk } from '../../src/slides/index.js';
import './font.css';
import talk from './talk.js';
import license from '@fontsource/ibm-plex-sans-jp/LICENSE?raw';

const notice = document.createElement('script');
notice.type = 'text/plain';
notice.textContent = license;
document.head.append(notice);
await createTalk(document.querySelector('#talk'), talk);
