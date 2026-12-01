import { boot } from '../layout.js';
import { renderGuide } from '../pages/guide.js';

boot('guide', (app) => { renderGuide(app); return 'How to use RTLForge'; });
