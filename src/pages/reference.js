import { md } from '../ui/md.js';
import { icon } from '../ui/icons.js';
import { footer } from './home.js';

const CARDS = [
  {
    t: 'Module anatomy', i: 'cell', body: `Every design is a module with typed ports.

\`\`\`verilog
module name #(parameter W = 8) (
  input              clk,
  input      [W-1:0] a,
  output reg [W-1:0] q,     // assigned in always
  output     [W-1:0] y      // assigned with assign
);
  wire [W-1:0] t = a ^ q;   // internal net
  assign y = t;
endmodule
\`\`\``,
  },
  {
    t: 'Number literals', i: 'bus', body: `Format: \`<width>'<base><digits>\`

| Literal | Meaning |
|---|---|
| \`4'b1010\` | 4-bit binary 10 |
| \`8'hFF\` | 8-bit hex 255 |
| \`12'd100\` | 12-bit decimal |
| \`-8'sd3\` | signed 8-bit −3 |
| \`4'b10x1\` | contains an unknown bit |
| \`'hA\` / \`10\` | unsized → 32 bits |

Underscores are ignored: \`16'b1010_0000_1111_0101\`.`,
  },
  {
    t: 'Operators', i: 'adder', body: `| Type | Operators |
|---|---|
| Bitwise | \`~  &  \\|  ^  ~^\` |
| Logical | \`!  &&  \\|\\|\` |
| Reduction | \`&a  \\|a  ^a  ~&a\` |
| Arithmetic | \`+  -  *  /  %  **\` |
| Relational | \`<  <=  >  >=\` |
| Equality | \`==  !=  ===  !==\` |
| Shift | \`<<  >>  <<<  >>>\` |
| Other | \`?:  {a,b}  {n{a}}\` |

\`===\` compares x/z exactly — use it only in testbenches.`,
  },
  {
    t: 'Blocking vs non-blocking', i: 'clock', body: `**The #1 rule of RTL:**

- Clocked logic → \`always @(posedge clk)\` with \`<=\`
- Combinational logic → \`always @(*)\` with \`=\`

\`\`\`verilog
// shift register: correct
always @(posedge clk) begin
  b <= a;
  c <= b;   // uses OLD b
end
\`\`\`

With \`=\`, \`c\` would get the *new* \`b\` (= \`a\`) and two flip-flops collapse into one. Try it in the Playground example *Blocking vs non-blocking*.`,
  },
  {
    t: 'Avoiding latches', i: 'alert', body: `A combinational block that doesn't assign an output on **every** path makes synthesis infer a latch.

\`\`\`verilog
// BAD: y keeps its value when sel==0
always @(*)
  if (sel) y = a;

// GOOD: default first
always @(*) begin
  y = 1'b0;
  if (sel) y = a;
end
\`\`\`

Also: always give \`case\` a \`default\`.`,
  },
  {
    t: 'Resets', i: 'reset', body: `\`\`\`verilog
// synchronous, active-high
always @(posedge clk)
  if (reset) q <= 0; else q <= d;

// asynchronous, active-low
always @(posedge clk or negedge rst_n)
  if (!rst_n) q <= 0; else q <= d;
\`\`\`

Async resets act immediately; sync resets wait for the clock edge. ASIC flows commonly use async-assert / sync-deassert.`,
  },
  {
    t: 'FSM template', i: 'fsm', body: `\`\`\`verilog
localparam IDLE = 2'd0, RUN = 2'd1, DONE = 2'd2;
reg [1:0] state, next;

// 1. state register
always @(posedge clk)
  if (reset) state <= IDLE;
  else       state <= next;

// 2. next-state logic
always @(*) begin
  next = state;               // default: stay
  case (state)
    IDLE: if (start) next = RUN;
    RUN:  if (last)  next = DONE;
    DONE:            next = IDLE;
  endcase
end

// 3. outputs (Moore)
assign busy = (state == RUN);
\`\`\``,
  },
  {
    t: 'Width rules that bite', i: 'target', body: `Verilog sizes an expression by the **widest operand, including the left-hand side** — and silently truncates.

\`\`\`verilog
wire [7:0] a, b;
wire [8:0] s1 = a + b;      // keeps carry ✔
wire [7:0] t  = a + b;
wire [8:0] s2 = t;          // carry already lost ✘
assign {cout, sum} = a + b; // 9-bit context ✔
\`\`\`

Undeclared names become **1-bit implicit wires** — RTLForge warns you about these.`,
  },
  {
    t: 'Testbench essentials', i: 'terminal', wide: true, body: `\`\`\`verilog
module tb;
  reg clk = 0, reset = 1;
  reg [7:0] a;
  wire [7:0] y;

  dut u (.clk(clk), .reset(reset), .a(a), .y(y));   // device under test

  always #5 clk = ~clk;              // 100 MHz clock (10 time units)

  initial begin
    $monitor("t=%0t a=%h y=%h", $time, a, y);   // prints on every change
    repeat (2) @(posedge clk);       // wait two clock edges
    reset = 0;
    a = 8'h3C; #10;
    if (y !== 8'hC3) $display("FAIL: y=%h", y);
    $finish;                         // end simulation
  end
endmodule
\`\`\`

Supported in RTLForge: \`$display $write $monitor $strobe $time $random $urandom $signed $unsigned $clog2 $finish\`, \`#delay\`, \`@(event)\`, \`wait()\`, \`repeat\`, \`forever\`, tasks and functions.`,
  },
  {
    t: 'Format specifiers', i: 'code', body: `| Spec | Prints |
|---|---|
| \`%b\` | binary |
| \`%h\` / \`%x\` | hex |
| \`%d\` | decimal (padded) |
| \`%0d\` | decimal, no padding |
| \`%o\` | octal |
| \`%t\` | time |
| \`%s\` / \`%c\` | string / char |
| \`%m\` | module path |`,
  },
];

export function renderReference(app) {
  app.innerHTML = `
  <div class="page-head"><div class="container">
    <span class="eyebrow">${icon('book', 14)} Learn</span>
    <h1>Verilog field guide</h1>
    <p>The essentials on one page — syntax, the rules that separate working RTL from simulation-only code, and copy-ready templates.</p>
  </div></div>
  <div class="container ref-grid">
    ${CARDS.map((c) => `<div class="ref-card ${c.wide ? 'wide' : ''}"><h3><span class="ticon">${icon(c.i, 18)}</span>${c.t}</h3><div class="prose">${md(c.body)}</div></div>`).join('')}
  </div>
  ${footer()}`;
}
