import { boot, params } from '../layout.js';
import { renderProblems } from '../pages/problems.js';
import { trackById } from '../data/index.js';

boot('problems', (app) => {
  const t = params.get('track');
  renderProblems(app, trackById.has(t) ? t : undefined);
  return trackById.has(t) ? `${trackById.get(t).title} problems` : 'All problems';
});
