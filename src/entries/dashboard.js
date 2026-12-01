import { boot } from '../layout.js';
import { renderDashboard } from '../pages/dashboard.js';

boot('dashboard', (app) => { renderDashboard(app); return 'My Dashboard'; });
