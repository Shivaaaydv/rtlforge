import { boot, params } from '../layout.js';
import { renderProblem } from '../pages/problem.js';
import { byId } from '../data/index.js';

boot('problems', (app) => {
  const id = params.get('id');
  renderProblem(app, id);
  return byId.has(id) ? byId.get(id).title : 'Problem not found';
});
