// Sequential problem set: flip-flops, counters, FSMs and real-world SoC blocks.
const I = (name, w = 1) => ({ name, dir: 'input', w });
const O = (name, w = 1) => ({ name, dir: 'output', w });
const seq = (extra = {}) => ({ type: 'seq', clock: 'clk', ...extra });
const RST = { name: 'reset', active: 1, cycles: 2, prob: 0.02 };

export default [
  // ───────────────────────── SEQUENTIAL ─────────────────────────
  {
    id: 'dff', track: 'seq', title: 'D Flip-Flop', difficulty: 'Easy',
    summary: 'Memory: capture on the rising clock edge.',
    concept: `Combinational logic has no memory. A **D flip-flop** stores one bit: at every **rising edge** of the clock it copies \`d\` to \`q\`, and holds that value until the next edge.

\`\`\`verilog
always @(posedge clk)
  q <= d;
\`\`\`

Use the **non-blocking** assignment \`<=\` for every flip-flop. All non-blocking updates in a clock edge happen *simultaneously*, exactly like real flip-flops sharing a clock. (Rule of thumb: \`<=\` in clocked blocks, \`=\` in combinational blocks.)`,
    task: 'Build a positive-edge-triggered D flip-flop.',
    ports: [I('clk'), I('d'), O('q')],
    diagram: { dff: true },
    test: seq(),
    hints: ['`q` must be declared `output reg q`.'],
    solution: `module top_module (input clk, input d, output reg q);
  always @(posedge clk)
    q <= d;
endmodule`,
  },
  {
    id: 'reg-sync-rst', track: 'seq', title: 'Register with Synchronous Reset', difficulty: 'Easy',
    summary: 'Reset that waits for the clock.',
    concept: `Flip-flops power up with random values (shown as **x** in simulation). A **reset** forces a known state.

A **synchronous** reset is just another input sampled at the clock edge:

\`\`\`verilog
always @(posedge clk)
  if (reset) q <= 8'd0;
  else       q <= d;
\`\`\`

The reset only takes effect at the next rising edge.`,
    task: 'An 8-bit register: on each rising edge, load `d`, unless `reset` (active-high, synchronous) is 1, in which case `q` becomes 0.',
    ports: [I('clk'), I('reset'), I('d', 8), O('q', 8)],
    test: seq({ reset: RST }),
    hints: ['Check reset first inside the clocked always block.'],
    solution: `module top_module (input clk, input reset, input [7:0] d, output reg [7:0] q);
  always @(posedge clk)
    if (reset) q <= 8'd0;
    else       q <= d;
endmodule`,
  },
  {
    id: 'reg-async-rst', track: 'seq', title: 'Async Active-Low Reset', difficulty: 'Medium',
    summary: 'Reset that acts immediately — the ASIC favourite.',
    concept: `An **asynchronous** reset clears the flip-flop *immediately*, without waiting for a clock. Many ASIC flows use an active-low async reset called \`rst_n\` (the \`_n\` suffix means active-low).

Put the reset edge in the sensitivity list:

\`\`\`verilog
always @(posedge clk or negedge rst_n)
  if (!rst_n) q <= 8'd0;
  else        q <= d;
\`\`\`

The checker asserts reset in the *middle* of clock cycles — a synchronous reset will fail this one!`,
    task: '8-bit register `q` loads `d` on rising clock edges; when `rst_n` goes low it clears to 0 **immediately**.',
    ports: [I('clk'), I('rst_n'), I('d', 8), O('q', 8)],
    test: seq({ reset: { name: 'rst_n', active: 0, cycles: 2, prob: 0.08 } }),
    hints: ['Sensitivity list: `@(posedge clk or negedge rst_n)`.'],
    solution: `module top_module (input clk, input rst_n, input [7:0] d, output reg [7:0] q);
  always @(posedge clk or negedge rst_n)
    if (!rst_n) q <= 8'd0;
    else        q <= d;
endmodule`,
  },
  {
    id: 'reg-en', track: 'seq', title: 'Load-Enable Register', difficulty: 'Easy',
    summary: 'Hold the value unless enabled.',
    concept: `Most registers in a CPU should only update sometimes — e.g. the instruction register loads only on a fetch. A **load enable** does this. When \`en = 0\`, the flip-flops simply keep their value (in hardware: a mux feeding \`q\` back to \`d\`).

In Verilog, *not assigning* a reg inside a clocked block means "keep the old value" — which is exactly right for flip-flops (unlike combinational blocks, where it creates a latch!).`,
    task: 'On each rising edge: if `reset` → `q = 0`; else if `en` → `q = d`; otherwise keep `q`.',
    ports: [I('clk'), I('reset'), I('en'), I('d', 8), O('q', 8)],
    test: seq({ reset: RST, inputs: { en: { p: 0.4 } } }),
    hints: ['`else if (en) q <= d;` — no final else needed.'],
    solution: `module top_module (input clk, input reset, input en, input [7:0] d, output reg [7:0] q);
  always @(posedge clk)
    if (reset)   q <= 8'd0;
    else if (en) q <= d;
endmodule`,
  },
  {
    id: 'edge-detect', track: 'seq', title: 'Rising-Edge Detector', difficulty: 'Medium',
    summary: 'Compare now with one cycle ago.',
    concept: `To detect a 0→1 transition of a signal, remember its value from the previous clock cycle and compare:

\`\`\`verilog
always @(posedge clk) prev <= in;
assign rise = in & ~prev;
\`\`\`

This is everywhere: turning a held button into a one-cycle "pressed" pulse, detecting start bits, generating interrupts on edges.`,
    task: '`prev` is `in` as sampled on the last rising clock edge (cleared to 0 by synchronous `reset`). Output `rise = in & ~prev` combinationally.',
    ports: [I('clk'), I('reset'), I('in'), O('rise')],
    test: seq({ reset: RST, inputs: { in: { p: 0.5, hold: 2 } } }),
    hints: ['You need one internal `reg prev;`.'],
    solution: `module top_module (input clk, input reset, input in, output rise);
  reg prev;
  always @(posedge clk)
    if (reset) prev <= 1'b0;
    else       prev <= in;
  assign rise = in & ~prev;
endmodule`,
  },
  {
    id: 'counter4', track: 'seq', title: '4-bit Binary Counter', difficulty: 'Easy',
    summary: 'q <= q + 1, with natural wrap-around.',
    concept: `A counter is a register whose next value is its current value plus one. A 4-bit counter wraps from 15 back to 0 automatically because the result is truncated to 4 bits.

\`\`\`verilog
always @(posedge clk)
  if (reset) q <= 0;
  else       q <= q + 1'b1;
\`\`\``,
    task: 'Count 0, 1, 2, … 15, 0, … on every rising edge. Synchronous active-high `reset` sets the count to 0.',
    ports: [I('clk'), I('reset'), O('q', 4)],
    test: seq({ reset: { ...RST, prob: 0.01 } }),
    hints: ['Declare `output reg [3:0] q`.'],
    solution: `module top_module (input clk, input reset, output reg [3:0] q);
  always @(posedge clk)
    if (reset) q <= 4'd0;
    else       q <= q + 4'd1;
endmodule`,
  },
  {
    id: 'decade', track: 'seq', title: 'Decade Counter with Enable', difficulty: 'Medium',
    summary: 'Count 0–9 for clocks and BCD displays.',
    concept: `Digital clocks count seconds as two digits: 0–9 and 0–5. A **decade counter** counts 0 to 9 then wraps to 0. Add an **enable** so the counter only advances when told — this is how you chain counters (the ones digit enables the tens digit when it wraps).`,
    task: 'When `en = 1`, count 0→9 and wrap to 0. When `en = 0`, hold. Synchronous `reset` → 0.',
    ports: [I('clk'), I('reset'), I('en'), O('q', 4)],
    test: seq({ reset: RST, inputs: { en: { p: 0.7 } } }),
    hints: ['Inside `if (en)`: `q <= (q == 4\'d9) ? 4\'d0 : q + 4\'d1;`'],
    solution: `module top_module (input clk, input reset, input en, output reg [3:0] q);
  always @(posedge clk)
    if (reset) q <= 4'd0;
    else if (en) q <= (q == 4'd9) ? 4'd0 : q + 4'd1;
endmodule`,
  },
  {
    id: 'updown', track: 'seq', title: 'Up/Down Counter with Load', difficulty: 'Medium',
    summary: 'Priority between control signals.',
    concept: `Real counters (timers in microcontrollers) can be **loaded** with a start value and count **up or down**. When several controls are active together, the order of your \`if / else if\` chain defines the **priority** — be explicit and match the spec.`,
    task: 'Priority: `reset` → 0; else `load` → `q = d`; else if `up` → `q + 1`; else `q − 1`. All synchronous, 8 bits, wrap-around.',
    ports: [I('clk'), I('reset'), I('load'), I('up'), I('d', 8), O('q', 8)],
    test: seq({ reset: RST, inputs: { load: { p: 0.1 }, up: { p: 0.6, hold: 6 } } }),
    hints: ['An if / else if / else if / else chain.'],
    solution: `module top_module (input clk, input reset, input load, input up, input [7:0] d, output reg [7:0] q);
  always @(posedge clk)
    if (reset)     q <= 8'd0;
    else if (load) q <= d;
    else if (up)   q <= q + 8'd1;
    else           q <= q - 8'd1;
endmodule`,
  },
  {
    id: 'sipo', track: 'seq', title: 'Serial-In Parallel-Out Shift Register', difficulty: 'Easy',
    summary: 'The receiving end of SPI, UART and JTAG.',
    concept: `Serial interfaces send one bit per clock. A **shift register** collects them into a parallel word: every clock, all bits move one position and the new bit enters at the end.

\`\`\`verilog
q <= {q[6:0], sin};   // shift left, new bit at LSB
\`\`\``,
    task: 'On each rising edge, shift `q` left by one and insert `sin` at bit 0. Synchronous `reset` clears `q`.',
    ports: [I('clk'), I('reset'), I('sin'), O('q', 8)],
    test: seq({ reset: RST }),
    hints: ['Use concatenation on the right-hand side.'],
    solution: `module top_module (input clk, input reset, input sin, output reg [7:0] q);
  always @(posedge clk)
    if (reset) q <= 8'd0;
    else       q <= {q[6:0], sin};
endmodule`,
  },
  {
    id: 'lfsr8', track: 'seq', title: '8-bit LFSR (PRBS Generator)', difficulty: 'Medium',
    summary: 'Pseudo-random numbers from XOR feedback.',
    concept: `A **Linear Feedback Shift Register** shifts while feeding back an XOR of selected "tap" bits. With the right taps (a *primitive polynomial*) it cycles through all 2ⁿ−1 non-zero states.

LFSRs are used for built-in self-test (BIST), PRBS link testing, scramblers (PCIe, Ethernet), and CRCs. They must never be all-zeros — that state is stuck forever — so reset to a non-zero **seed**.`,
    task: 'Implement a Fibonacci LFSR for x⁸+x⁶+x⁵+x⁴+1: `fb = q[7] ^ q[5] ^ q[4] ^ q[3]`, then `q <= {q[6:0], fb}`. Synchronous `reset` loads the seed `8\'h01`.',
    ports: [I('clk'), I('reset'), O('q', 8)],
    test: seq({ reset: { ...RST, prob: 0.005 }, cycles: 300 }),
    hints: ['A wire for the feedback bit keeps it readable.'],
    solution: `module top_module (input clk, input reset, output reg [7:0] q);
  wire fb = q[7] ^ q[5] ^ q[4] ^ q[3];
  always @(posedge clk)
    if (reset) q <= 8'h01;
    else       q <= {q[6:0], fb};
endmodule`,
  },
  {
    id: 'tick-gen', track: 'seq', title: 'Clock-Enable Tick Generator', difficulty: 'Medium',
    summary: 'Don’t divide clocks — generate enables.',
    concept: `Beginners often create slow clocks with \`always @(posedge slow_clk)\` where \`slow_clk\` is a divided signal. In real chips this causes **clock-domain** and **timing** headaches.

The professional way: keep one clock, and generate a one-cycle **tick** (clock enable) every N cycles. Other logic does \`if (tick) ...\`. UART baud generators, timers and PWM all work like this.`,
    task: 'Count 0,1,2,3,4,0,… on each edge (`reset` → 0). Output `tick = 1` while the count equals 4.',
    ports: [I('clk'), I('reset'), O('tick')],
    test: seq({ reset: { ...RST, prob: 0.01 } }),
    hints: ['A 3-bit counter is enough.', '`assign tick = (cnt == 3\'d4);`'],
    solution: `module top_module (input clk, input reset, output tick);
  reg [2:0] cnt;
  always @(posedge clk)
    if (reset || cnt == 3'd4) cnt <= 3'd0;
    else                      cnt <= cnt + 3'd1;
  assign tick = (cnt == 3'd4);
endmodule`,
  },
  {
    id: 'sync2ff', track: 'seq', title: 'Two-Flop Synchronizer', difficulty: 'Easy',
    summary: 'Clock domain crossing & metastability.',
    concept: `When a signal comes from another clock domain (or a button), it can change right at the clock edge, sending a flip-flop into **metastability** — an in-between voltage that takes time to resolve.

The standard fix is a **two-flop synchronizer**: the first flop may go metastable, but it has a whole clock period to settle before the second flop samples it.

\`\`\`verilog
always @(posedge clk) begin
  s1 <= async_in;
  s2 <= s1;
end
\`\`\`

Note the non-blocking \`<=\`: with blocking \`=\` both flops would collapse into one!`,
    task: 'Pass `async_in` through two flip-flops; `sync_out` is the second flop. `reset` (sync) clears both.',
    ports: [I('clk'), I('reset'), I('async_in'), O('sync_out')],
    test: seq({ reset: RST, inputs: { async_in: { p: 0.5, hold: 3 } } }),
    hints: ['Two regs, both updated with `<=` in the same block.'],
    solution: `module top_module (input clk, input reset, input async_in, output reg sync_out);
  reg s1;
  always @(posedge clk)
    if (reset) begin s1 <= 1'b0; sync_out <= 1'b0; end
    else begin
      s1       <= async_in;
      sync_out <= s1;
    end
endmodule`,
  },

  // ───────────────────────── FSM ─────────────────────────
  {
    id: 'seq-1011', track: 'fsm', title: 'Sequence Detector “1011” (Mealy)', difficulty: 'Medium',
    summary: 'The classic interview FSM, with overlap.',
    concept: `A **finite state machine** remembers "how much of the pattern have I seen?". For the pattern **1011**:

- **S0**: nothing matched
- **S1**: seen \`1\`
- **S2**: seen \`10\`
- **S3**: seen \`101\`

In a **Mealy** machine the output depends on the state *and* the current input, so \`det\` rises in the same cycle the final \`1\` arrives (state S3 with input 1).

**Overlapping**: after detecting 1011, the last \`1\` can start a new match — go to S1, not S0. (\`1011011\` contains two detections.)

The standard two-block style:

\`\`\`verilog
always @(posedge clk) state <= reset ? S0 : next;  // state register
always @(*) begin                                  // next-state logic
  case (state) ... endcase
end
\`\`\``,
    task: 'Assert `det = 1` (combinationally) when the current `in` completes the pattern **1011**. Overlapping matches count. Synchronous `reset` returns to the idle state.',
    ports: [I('clk'), I('reset'), I('in'), O('det')],
    diagram: { fsm: { states: ['S0', 'S1', 'S2', 'S3'], edges: [['S0', 'S1', '1'], ['S0', 'S0', '0'], ['S1', 'S1', '1'], ['S1', 'S2', '0'], ['S2', 'S3', '1'], ['S2', 'S0', '0'], ['S3', 'S1', '1/1'], ['S3', 'S2', '0']] } },
    test: seq({ reset: { ...RST, prob: 0.01 }, cycles: 400 }),
    hints: ['From S3: input 1 → det=1 and go to S1 (overlap); input 0 → S2 (we have "10").', 'From S1 with input 1 you stay in S1.'],
    solution: `module top_module (input clk, input reset, input in, output det);
  localparam S0 = 2'd0, S1 = 2'd1, S2 = 2'd2, S3 = 2'd3;
  reg [1:0] state, next;

  always @(posedge clk)
    if (reset) state <= S0;
    else       state <= next;

  always @(*) begin
    case (state)
      S0: next = in ? S1 : S0;
      S1: next = in ? S1 : S2;
      S2: next = in ? S3 : S0;
      default: next = in ? S1 : S2;   // S3
    endcase
  end

  assign det = (state == S3) && in;
endmodule`,
  },
  {
    id: 'moore-110', track: 'fsm', title: 'Moore Detector “110”', difficulty: 'Medium',
    summary: 'Outputs that depend only on the state.',
    concept: `In a **Moore** machine the output depends only on the current state. The output is glitch-free and registered-friendly, but it appears **one cycle later** than a Mealy output, and often needs an extra state.

For **110** we add a "found" state **S3** whose output is 1:

- S0 (nothing) → S1 on 1
- S1 (\`1\`) → S2 on 1
- S2 (\`11\`) → **S3** on 0, stay S2 on 1
- S3 (\`110\`, det=1) → S1 on 1, S0 on 0`,
    task: '`det = 1` while the FSM is in the state reached right after seeing **1, 1, 0**. `det` must depend only on the state. Synchronous `reset`.',
    ports: [I('clk'), I('reset'), I('in'), O('det')],
    diagram: { fsm: { states: ['S0', 'S1', 'S2', 'S3/1'], edges: [['S0', 'S1', '1'], ['S0', 'S0', '0'], ['S1', 'S2', '1'], ['S1', 'S0', '0'], ['S2', 'S2', '1'], ['S2', 'S3/1', '0'], ['S3/1', 'S1', '1'], ['S3/1', 'S0', '0']] } },
    test: seq({ reset: { ...RST, prob: 0.01 }, cycles: 400 }),
    hints: ['`assign det = (state == S3);`'],
    solution: `module top_module (input clk, input reset, input in, output det);
  localparam S0 = 2'd0, S1 = 2'd1, S2 = 2'd2, S3 = 2'd3;
  reg [1:0] state;

  always @(posedge clk) begin
    if (reset) state <= S0;
    else case (state)
      S0: state <= in ? S1 : S0;
      S1: state <= in ? S2 : S0;
      S2: state <= in ? S2 : S3;
      default: state <= in ? S1 : S0;
    endcase
  end

  assign det = (state == S3);
endmodule`,
  },
  {
    id: 'traffic', track: 'fsm', title: 'Traffic Light Controller', difficulty: 'Medium',
    summary: 'Timed states: FSM + counter.',
    concept: `Most real FSMs stay in a state for a number of cycles. Pair the state register with a **timer counter** that resets whenever the state changes.

\`\`\`verilog
if (timer == DURATION-1) begin state <= NEXT; timer <= 0; end
else timer <= timer + 1;
\`\`\`

Encode the lights as outputs of the state (Moore style).`,
    task: 'Cycle **GREEN for 4 cycles → YELLOW for 2 → RED for 3 →** back to GREEN. Output `light = {red, yellow, green}` (one-hot). Synchronous `reset` starts a fresh GREEN period.',
    ports: [I('clk'), I('reset'), O('light', 3)],
    diagram: { fsm: { states: ['GREEN', 'YELLOW', 'RED'], edges: [['GREEN', 'YELLOW', '4 cyc'], ['YELLOW', 'RED', '2 cyc'], ['RED', 'GREEN', '3 cyc']] } },
    test: seq({ reset: { ...RST, prob: 0.01 }, cycles: 300 }),
    hints: ['After reset, the first GREEN lasts exactly 4 cycles (count 0..3).', 'Use a 2-bit state and a 2-bit timer.'],
    solution: `module top_module (input clk, input reset, output reg [2:0] light);
  localparam G = 2'd0, Y = 2'd1, R = 2'd2;
  reg [1:0] state, timer;

  always @(posedge clk) begin
    if (reset) begin state <= G; timer <= 2'd0; end
    else case (state)
      G: if (timer == 2'd3) begin state <= Y; timer <= 2'd0; end else timer <= timer + 2'd1;
      Y: if (timer == 2'd1) begin state <= R; timer <= 2'd0; end else timer <= timer + 2'd1;
      default: if (timer == 2'd2) begin state <= G; timer <= 2'd0; end else timer <= timer + 2'd1;
    endcase
  end

  always @(*) begin
    case (state)
      G: light = 3'b001;
      Y: light = 3'b010;
      default: light = 3'b100;
    endcase
  end
endmodule`,
  },
  {
    id: 'vending', track: 'fsm', title: 'Vending Machine', difficulty: 'Hard',
    summary: '₹5 and ₹10 coins, ₹15 item, give change.',
    concept: `A vending machine is an FSM whose state is the **credit** inserted so far (0, 5 or 10). Each clock cycle at most one coin arrives.

Registered outputs (\`dispense\`, \`change\`) are updated on the clock edge along with the state, so they appear the cycle *after* the deciding coin — clean, glitch-free signals for driving motors.`,
    task: `Inputs \`coin5\`/\`coin10\` pulse for one cycle (never both). On each rising edge compute \`sum = credit + coin value\`:

- if \`sum >= 15\`: \`dispense <= 1\`, \`change <= (sum == 20)\`, credit returns to 0
- otherwise: \`dispense <= 0\`, \`change <= 0\`, credit = sum

Synchronous \`reset\` clears credit and both outputs.`,
    ports: [I('clk'), I('reset'), I('coin5'), I('coin10'), O('dispense'), O('change')],
    test: seq({
      reset: RST, cycles: 400,
      script: (i, rng) => { const r = rng(); return { coin5: r < 0.3 ? 1 : 0, coin10: r >= 0.3 && r < 0.5 ? 1 : 0 }; },
    }),
    hints: ['Credit can be 0, 5 or 10 — store it in a small register (e.g. 5 bits holding the rupee value).', 'Compute `sum` combinationally, then decide.'],
    solution: `module top_module (input clk, input reset, input coin5, input coin10, output reg dispense, output reg change);
  reg  [4:0] credit;
  wire [4:0] sum = credit + (coin5 ? 5'd5 : 5'd0) + (coin10 ? 5'd10 : 5'd0);

  always @(posedge clk) begin
    if (reset) begin
      credit <= 5'd0; dispense <= 1'b0; change <= 1'b0;
    end else if (sum >= 5'd15) begin
      dispense <= 1'b1;
      change   <= (sum == 5'd20);
      credit   <= 5'd0;
    end else begin
      dispense <= 1'b0;
      change   <= 1'b0;
      credit   <= sum;
    end
  end
endmodule`,
  },
  {
    id: 'debounce', track: 'fsm', title: 'Button Debouncer', difficulty: 'Hard',
    summary: 'Mechanical switches bounce. Filter them.',
    concept: `When you press a mechanical button, the contacts **bounce** for a few milliseconds, producing a burst of 0/1 transitions. A debouncer only accepts a new level after the input has been **stable** for a while.

Approach: keep the current clean output. Whenever the noisy input *differs* from it, count consecutive cycles; if it disagrees for long enough, accept it. If the input agrees again, reset the counter.`,
    task: `On each rising edge (synchronous \`reset\` → \`clean = 0\`, counter = 0):

- if \`noisy == clean\`: counter ← 0
- else if counter == 3: \`clean ← noisy\`, counter ← 0
- else: counter ← counter + 1

So \`noisy\` must disagree with \`clean\` on **4 consecutive** edges to be accepted.`,
    ports: [I('clk'), I('reset'), I('noisy'), O('clean')],
    test: seq({ reset: RST, cycles: 500, inputs: { noisy: { p: 0.5, hold: 4 } } }),
    hints: ['A 2-bit counter is enough.'],
    solution: `module top_module (input clk, input reset, input noisy, output reg clean);
  reg [1:0] cnt;
  always @(posedge clk) begin
    if (reset) begin clean <= 1'b0; cnt <= 2'd0; end
    else if (noisy == clean) cnt <= 2'd0;
    else if (cnt == 2'd3) begin clean <= noisy; cnt <= 2'd0; end
    else cnt <= cnt + 2'd1;
  end
endmodule`,
  },

  // ───────────────────────── REAL-WORLD SOC BLOCKS ─────────────────────────
  {
    id: 'pwm', track: 'soc', title: 'PWM Generator', difficulty: 'Medium',
    summary: 'Motor speed & LED brightness control.',
    concept: `**Pulse-Width Modulation** controls average power by switching fast: a 25% duty cycle LED looks 25% bright. Every microcontroller has PWM timers.

Implementation: a free-running counter compares against the duty value:

\`\`\`verilog
always @(posedge clk) cnt <= cnt + 1;
assign pwm = (cnt < duty);
\`\`\`

\`duty = 0\` → always off, \`duty = 128\` → 50%.`,
    task: 'Keep an 8-bit free-running counter `cnt` (sync `reset` → 0). Output `pwm = (cnt < duty)` combinationally.',
    ports: [I('clk'), I('reset'), I('duty', 8), O('pwm')],
    test: seq({ reset: { ...RST, prob: 0 }, cycles: 600, inputs: { duty: { hold: 80 } } }),
    hints: ['The counter wraps from 255 to 0 by itself.'],
    solution: `module top_module (input clk, input reset, input [7:0] duty, output pwm);
  reg [7:0] cnt;
  always @(posedge clk)
    if (reset) cnt <= 8'd0;
    else       cnt <= cnt + 8'd1;
  assign pwm = (cnt < duty);
endmodule`,
  },
  {
    id: 'uart-tx', track: 'soc', title: 'UART Transmitter (8N1)', difficulty: 'Hard',
    summary: 'Serial comms like every Arduino’s Serial.print.',
    concept: `**UART** sends bytes one bit at a time with no clock wire. The line idles at **1**. A frame (8N1) is:

\`\`\`
idle  start  d0 d1 d2 d3 d4 d5 d6 d7  stop  idle
 1      0    ── LSB first ──────────    1     1
\`\`\`

Each bit is held for a fixed number of clock cycles (\`CLKS_PER_BIT\`). A neat implementation loads a 10-bit shift frame \`{1'b1, data, 1'b0}\` and walks through it.`,
    task: `\`CLKS_PER_BIT = 4\`. Registered outputs, synchronous \`reset\` → \`tx = 1\`, \`busy = 0\`.

- When idle and \`start = 1\` on a rising edge: latch \`data\`, set \`busy = 1\` and drive the start bit (\`tx = 0\`) **on that same edge**.
- Each bit (start, d0…d7, stop) lasts exactly 4 cycles.
- On the edge that ends the stop bit, \`busy\` returns to 0 (\`tx\` stays 1). \`start\` is ignored while busy.`,
    ports: [I('clk'), I('reset'), I('start'), I('data', 8), O('tx'), O('busy')],
    test: seq({ reset: { ...RST, prob: 0 }, cycles: 700, inputs: { start: { p: 0.15 } } }),
    hints: ['Track: a cycle counter (0..3) and a bit index (0..9).', 'Frame register: `{1\'b1, data, 1\'b0}` — bit 0 is the start bit.'],
    solution: `module top_module (input clk, input reset, input start, input [7:0] data, output reg tx, output reg busy);
  reg [9:0] frame;
  reg [3:0] bitn;
  reg [1:0] cnt;

  always @(posedge clk) begin
    if (reset) begin
      tx <= 1'b1; busy <= 1'b0; cnt <= 2'd0; bitn <= 4'd0;
    end else if (!busy) begin
      if (start) begin
        frame <= {1'b1, data, 1'b0};
        busy  <= 1'b1;
        tx    <= 1'b0;          // start bit
        cnt   <= 2'd0;
        bitn  <= 4'd0;
      end
    end else if (cnt == 2'd3) begin
      cnt <= 2'd0;
      if (bitn == 4'd9) begin
        busy <= 1'b0;
        tx   <= 1'b1;
      end else begin
        bitn <= bitn + 4'd1;
        tx   <= frame[bitn + 4'd1];
      end
    end else
      cnt <= cnt + 2'd1;
  end
endmodule`,
  },
  {
    id: 'sync-fifo', track: 'soc', title: 'Synchronous FIFO (8×8)', difficulty: 'Hard',
    summary: 'The most-asked design interview question.',
    concept: `A **FIFO** buffers data between a producer and consumer running at different rates. It's a small memory plus a **write pointer**, a **read pointer** and a way to tell **full** from **empty**.

Here we keep an occupancy **count**:
- \`empty = (count == 0)\`, \`full = (count == 8)\`
- a write happens if \`wr_en && !full\`; a read if \`rd_en && !empty\`
- \`count\` changes by \`+write −read\` (both can happen in the same cycle)

Memories are declared as arrays: \`reg [7:0] mem [0:7];\``,
    task: `8 entries × 8 bits. On each rising edge (synchronous \`reset\` clears pointers, count and \`rd_data\`):

- if write allowed: \`mem[wptr] ← wr_data\`, wptr++
- if read allowed: \`rd_data ← mem[rptr]\` (registered), rptr++

\`full\`/\`empty\` are combinational from the count. Overflowing writes and underflowing reads are ignored.`,
    ports: [I('clk'), I('reset'), I('wr_en'), I('wr_data', 8), I('rd_en'), O('rd_data', 8), O('full'), O('empty')],
    test: seq({
      reset: { ...RST, prob: 0.003 }, cycles: 700,
      script: (i, rng) => { const phase = Math.floor(i / 60) % 3; const pw = [0.75, 0.25, 0.5][phase]; return { wr_en: rng() < pw ? 1 : 0, rd_en: rng() < 1 - pw ? 1 : 0, wr_data: Math.floor(rng() * 256) }; },
    }),
    hints: ['3-bit pointers wrap around automatically after 7.', 'A 4-bit count holds 0..8.'],
    solution: `module top_module (
  input clk, input reset,
  input wr_en, input [7:0] wr_data,
  input rd_en, output reg [7:0] rd_data,
  output full, output empty
);
  reg [7:0] mem [0:7];
  reg [2:0] wptr, rptr;
  reg [3:0] count;

  assign full  = (count == 4'd8);
  assign empty = (count == 4'd0);
  wire do_wr = wr_en && !full;
  wire do_rd = rd_en && !empty;

  always @(posedge clk) begin
    if (reset) begin
      wptr <= 3'd0; rptr <= 3'd0; count <= 4'd0; rd_data <= 8'd0;
    end else begin
      if (do_wr) begin mem[wptr] <= wr_data; wptr <= wptr + 3'd1; end
      if (do_rd) begin rd_data <= mem[rptr]; rptr <= rptr + 3'd1; end
      count <= count + do_wr - do_rd;
    end
  end
endmodule`,
  },
  {
    id: 'rr-arbiter', track: 'soc', title: 'Round-Robin Arbiter', difficulty: 'Hard',
    summary: 'Fair bus access for 4 masters.',
    concept: `When several masters (CPU, DMA, GPU…) want the same bus, an **arbiter** grants one per cycle. A fixed-priority arbiter can **starve** low-priority masters. **Round-robin** is fair: after granting master *i*, the search for the next grant starts at *i+1*.

A loop over the 4 positions starting at \`last+1\` (mod 4) is easy to read and synthesizes to a small rotate + priority-encoder.`,
    task: `Registered one-hot \`grant[3:0]\`. On each rising edge, search requesters starting from \`(last+1) mod 4\` upward; grant the first with \`req\` high and remember it as \`last\`. If no requests, \`grant ← 0\` and \`last\` is unchanged. Synchronous \`reset\`: \`grant = 0\`, \`last = 3\` (so the first search starts at 0).`,
    ports: [I('clk'), I('reset'), I('req', 4), O('grant', 4)],
    test: seq({ reset: { ...RST, prob: 0.005 }, cycles: 500 }),
    hints: ['Use blocking temporaries (`found`, `idx`) inside the clocked block, and `<=` for the real registers.', '`(last + k) % 4` with k = 1..4.'],
    solution: `module top_module (input clk, input reset, input [3:0] req, output reg [3:0] grant);
  reg [1:0] last;
  reg [1:0] idx;
  reg found;
  integer k;

  always @(posedge clk) begin
    if (reset) begin
      grant <= 4'd0;
      last  <= 2'd3;
    end else begin
      found = 1'b0;
      idx   = 2'd0;
      for (k = 1; k <= 4; k = k + 1)
        if (!found && req[(last + k) % 4]) begin
          found = 1'b1;
          idx   = (last + k) % 4;
        end
      if (found) begin
        grant <= 4'b0001 << idx;
        last  <= idx;
      end else
        grant <= 4'd0;
    end
  end
endmodule`,
  },
  {
    id: 'regfile', track: 'soc', title: 'Register File (8×8, 2R1W)', difficulty: 'Medium',
    summary: 'RISC-V style, with x0 hard-wired to zero.',
    concept: `A CPU's **register file** has two read ports (for \`rs1\` and \`rs2\`) and one write port (for \`rd\`). Reads are combinational; writes happen on the clock edge.

In RISC-V, register **x0** always reads as 0, and writes to it are ignored — this makes many instructions double as others (e.g. \`mv\` is \`addi rd, rs, 0\`).`,
    task: 'Eight 8-bit registers. On a rising edge with `we = 1` and `waddr != 0`, write `wdata`. `rdata1 = R[raddr1]`, `rdata2 = R[raddr2]` combinationally; reading address 0 always returns 0.',
    ports: [I('clk'), I('we'), I('waddr', 3), I('wdata', 8), I('raddr1', 3), I('raddr2', 3), O('rdata1', 8), O('rdata2', 8)],
    test: seq({ cycles: 400, inputs: { we: { p: 0.6 } } }),
    hints: ['`reg [7:0] regs [0:7];`', '`assign rdata1 = (raddr1 == 0) ? 8\'d0 : regs[raddr1];`'],
    solution: `module top_module (
  input clk, input we,
  input [2:0] waddr, input [7:0] wdata,
  input [2:0] raddr1, input [2:0] raddr2,
  output [7:0] rdata1, output [7:0] rdata2
);
  reg [7:0] regs [0:7];

  always @(posedge clk)
    if (we && waddr != 3'd0)
      regs[waddr] <= wdata;

  assign rdata1 = (raddr1 == 3'd0) ? 8'd0 : regs[raddr1];
  assign rdata2 = (raddr2 == 3'd0) ? 8'd0 : regs[raddr2];
endmodule`,
  },
  {
    id: 'mac', track: 'soc', title: 'Multiply-Accumulate (MAC)', difficulty: 'Medium',
    summary: 'The core op of DSPs and AI accelerators.',
    concept: `AI accelerators (TPUs, NPUs) are mostly huge arrays of **MAC** units: \`acc = acc + a × b\`. Filters and dot products are sequences of MACs.

Watch the widths: an 8×8 product is 16 bits, and summing many of them grows further — we use a 20-bit accumulator. Because \`acc\` (20 bits) is in the expression, Verilog evaluates \`a * b\` at 20 bits too.`,
    task: 'On each rising edge: if `reset` or `clear` → `acc = 0`; else if `en` → `acc = acc + a*b` (unsigned, 20-bit wrap-around).',
    ports: [I('clk'), I('reset'), I('clear'), I('en'), I('a', 8), I('b', 8), O('acc', 20)],
    test: seq({ reset: { ...RST, prob: 0 }, cycles: 400, inputs: { clear: { p: 0.04 }, en: { p: 0.7 } } }),
    hints: ['`acc <= acc + a * b;`'],
    solution: `module top_module (input clk, input reset, input clear, input en, input [7:0] a, input [7:0] b, output reg [19:0] acc);
  always @(posedge clk)
    if (reset || clear) acc <= 20'd0;
    else if (en)        acc <= acc + a * b;
endmodule`,
  },
  {
    id: 'moving-avg', track: 'soc', title: 'Moving-Average Filter', difficulty: 'Hard',
    summary: '4-tap FIR filter for sensor smoothing.',
    concept: `A **moving average** smooths noisy sensor data by averaging the last N samples — the simplest **FIR filter**. Hardware keeps the samples in a shift register (a "tap delay line").

Dividing by 4 is a right shift by 2 — but add the four 8-bit samples in a **10-bit** sum first, or you'll overflow.`,
    task: 'Keep the last four samples `s0` (newest) … `s3` (oldest): each rising edge `s0 ← x`, `s1 ← s0`, `s2 ← s1`, `s3 ← s2` (sync `reset` clears all). Output `y = (s0 + s1 + s2 + s3) >> 2` combinationally (8 bits).',
    ports: [I('clk'), I('reset'), I('x', 8), O('y', 8)],
    test: seq({ reset: { ...RST, prob: 0.005 }, cycles: 400 }),
    hints: ['`wire [9:0] sum = s0 + s1 + s2 + s3;`', '`assign y = sum[9:2];`'],
    solution: `module top_module (input clk, input reset, input [7:0] x, output [7:0] y);
  reg [7:0] s0, s1, s2, s3;
  always @(posedge clk)
    if (reset) begin s0 <= 0; s1 <= 0; s2 <= 0; s3 <= 0; end
    else begin s0 <= x; s1 <= s0; s2 <= s1; s3 <= s2; end
  wire [9:0] sum = s0 + s1 + s2 + s3;
  assign y = sum[9:2];
endmodule`,
  },
];
