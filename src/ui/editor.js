import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, Decoration } from '@codemirror/view';
import { EditorState, StateField, StateEffect } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { StreamLanguage, bracketMatching, indentOnInput, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { closeBrackets, autocompletion, completeFromList, snippetCompletion } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { verilog } from '@codemirror/legacy-modes/mode/verilog';
import { tags as t } from '@lezer/highlight';

const style = HighlightStyle.define([
  { tag: t.keyword, color: '#0b7a4b', fontWeight: '600' },
  { tag: [t.typeName, t.definitionKeyword], color: '#7c3aed' },
  { tag: [t.number, t.integer], color: '#c2410c' },
  { tag: t.string, color: '#b45309' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#8a9a93', fontStyle: 'italic' },
  { tag: [t.meta, t.special(t.variableName)], color: '#2563eb' },
  { tag: t.operator, color: '#0f766e' },
  { tag: t.bracket, color: '#5d7068' },
  { tag: t.variableName, color: '#0a1f16' },
  { tag: t.atom, color: '#c2410c' },
]);

const KW = 'module endmodule input output inout wire reg logic integer parameter localparam assign always initial begin end if else case casez casex endcase default for while repeat forever posedge negedge generate endgenerate genvar function endfunction task endtask signed'.split(' ');
const completions = [
  ...KW.map((k) => ({ label: k, type: 'keyword' })),
  ...['$display', '$monitor', '$finish', '$time', '$random', '$signed', '$unsigned', '$clog2', '$strobe', '$write'].map((k) => ({ label: k, type: 'function' })),
  snippetCompletion('always @(posedge clk) begin\n\t${}\nend', { label: 'always_ff', detail: 'clocked block', type: 'text' }),
  snippetCompletion('always @(*) begin\n\t${}\nend', { label: 'always_comb', detail: 'combinational block', type: 'text' }),
  snippetCompletion('case (${sel})\n\t${0}: ;\n\tdefault: ;\nendcase', { label: 'case', detail: 'case statement', type: 'text' }),
  snippetCompletion('if (${cond}) begin\n\t${}\nend else begin\n\t\nend', { label: 'ifelse', detail: 'if / else', type: 'text' }),
  snippetCompletion('for (i = 0; i < ${N}; i = i + 1) begin\n\t${}\nend', { label: 'for', detail: 'for loop', type: 'text' }),
];

const setErr = StateEffect.define();
const errField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setErr)) deco = e.value;
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function createEditor(parent, doc, { onChange, onRun, onSubmit } = {}) {
  const run = (fn) => () => { fn?.(); return true; };
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(),
        indentOnInput(), bracketMatching(), closeBrackets(), highlightSelectionMatches(),
        StreamLanguage.define(verilog), syntaxHighlighting(style),
        autocompletion({ override: [completeFromList(completions)], icons: false }),
        EditorState.tabSize.of(2),
        keymap.of([
          { key: 'Mod-Enter', run: run(onRun) },
          { key: 'Mod-Shift-Enter', run: run(onSubmit) },
          { key: 'Mod-s', run: run(onSubmit), preventDefault: true },
          indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap,
        ]),
        errField,
        EditorView.updateListener.of((u) => { if (u.docChanged) onChange?.(u.state.doc.toString()); }),
        EditorView.theme({ '&': { height: '100%', backgroundColor: '#fff' }, '.cm-content': { padding: '10px 0' }, '.cm-scroller': { fontSize: '15px' } }),
      ],
    }),
  });
  return {
    view,
    get: () => view.state.doc.toString(),
    set: (text) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }),
    markErrors(lines) {
      const decos = [];
      const doc = view.state.doc;
      for (const ln of [...new Set(lines)].sort((a, b) => a - b)) {
        if (ln >= 1 && ln <= doc.lines) decos.push(Decoration.line({ class: 'cm-errline' }).range(doc.line(ln).from));
      }
      view.dispatch({ effects: setErr.of(Decoration.set(decos)) });
    },
    goto(line) {
      const doc = view.state.doc;
      if (line < 1 || line > doc.lines) return;
      const l = doc.line(line);
      view.dispatch({ selection: { anchor: l.from }, scrollIntoView: true });
      view.focus();
    },
    focus: () => view.focus(),
  };
}
