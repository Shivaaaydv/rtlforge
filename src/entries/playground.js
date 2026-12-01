import { boot } from '../layout.js';
import { renderPlayground } from '../pages/playground.js';

boot('playground', (app) => { renderPlayground(app); return 'Verilog Playground'; });
