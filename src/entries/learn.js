import { boot } from '../layout.js';
import { renderReference } from '../pages/reference.js';

boot('learn', (app) => { renderReference(app); return 'Learn Verilog'; });
