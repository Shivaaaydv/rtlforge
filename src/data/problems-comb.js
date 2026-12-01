// Combinational problem set: foundations, vectors, building blocks, arithmetic.
const I = (name, w = 1) => ({ name, dir: 'input', w });
const O = (name, w = 1) => ({ name, dir: 'output', w });

export default [
  // ───────────────────────── FOUNDATIONS ─────────────────────────
  {
    id: 'tie-high', track: 'basics', title: 'Tie-High Cell', difficulty: 'Easy',
    summary: 'Your first module: drive a constant logic 1.',
    concept: `Every Verilog design is built from **modules**. A module has a name, a list of **ports** (its pins), and a body that describes what it does.

\`\`\`verilog
module my_cell (output out);
  assign out = 1'b1;   // continuous assignment
endmodule
\`\`\`

\`assign\` creates a permanent connection: the left side is *always* equal to the right side, like soldering a wire. \`1'b1\` is a literal: **1** bit wide, written in **b**inary, value **1**.

In real chips, standard-cell libraries contain *tie-high* and *tie-low* cells that safely connect unused inputs to VDD or GND.`,
    task: 'Build a tie-high cell: the output `out` must always be logic **1**.',
    ports: [O('out')],
    hints: ['Use a continuous assignment: `assign out = ...;`', "A 1-bit literal one is written `1'b1`."],
    solution: `module top_module (output out);
  assign out = 1'b1;
endmodule`,
  },
  {
    id: 'buffer', track: 'basics', title: 'Buffer', difficulty: 'Easy',
    summary: 'Connect an input straight to an output.',
    concept: `A **buffer** passes its input to its output unchanged. In silicon, buffers restore signal strength and drive long wires or large fan-out — clock trees are built from them.

In Verilog, direction matters: data flows from the right-hand side of \`assign\` to the left-hand side.

\`\`\`verilog
assign out = in;   // out follows in
\`\`\``,
    task: 'Make `out` follow `in`.',
    ports: [I('in'), O('out')],
    hints: ['`assign out = in;` — the target always goes on the left.'],
    solution: `module top_module (input in, output out);
  assign out = in;
endmodule`,
  },
  {
    id: 'inverter', track: 'basics', title: 'Inverter (NOT Gate)', difficulty: 'Easy',
    summary: 'The simplest CMOS cell: one PMOS + one NMOS.',
    concept: `The CMOS inverter is the heart of digital VLSI: a PMOS transistor pulls the output up to VDD when the input is 0, and an NMOS pulls it down to GND when the input is 1.

Verilog has two "not" operators:
- \`~\` — **bitwise** NOT (inverts every bit of a vector)
- \`!\` — **logical** NOT (treats the whole value as true/false, result is 1 bit)

For a single bit they behave the same, but get into the habit of using \`~\` for logic.`,
    task: 'Implement an inverter: `out = NOT in`.',
    ports: [I('in'), O('out')],
    diagram: { gate: 'not' },
    hints: ['Use the bitwise NOT operator `~`.'],
    solution: `module top_module (input in, output out);
  assign out = ~in;
endmodule`,
  },
  {
    id: 'and-gate', track: 'basics', title: 'Two-Input AND', difficulty: 'Easy',
    summary: 'Bitwise operators: & | ^',
    concept: `Verilog's bitwise operators map directly to logic gates:

| Operator | Gate |
|---|---|
| \`a & b\` | AND |
| \`a \\| b\` | OR |
| \`a ^ b\` | XOR |
| \`~(a & b)\` | NAND |

Don't confuse \`&\` (bitwise AND) with \`&&\` (logical AND). On single bits they match, but on vectors \`&&\` returns only one bit.`,
    task: 'Output `out = a AND b`.',
    ports: [I('a'), I('b'), O('out')],
    diagram: { gate: 'and' },
    hints: ['`assign out = a & b;`'],
    solution: `module top_module (input a, input b, output out);
  assign out = a & b;
endmodule`,
  },
  {
    id: 'gate-library', track: 'basics', title: 'Standard Gate Library', difficulty: 'Easy',
    summary: 'Six gates, one module, six outputs.',
    concept: `A **standard cell library** is the set of pre-designed gates a foundry gives you (e.g. AND2, NOR2, XNOR2…). Synthesis tools map your Verilog onto these cells.

A module can have many outputs; each gets its own \`assign\`. All the assigns run **in parallel** — order in the file doesn't matter. Hardware isn't a program that runs line by line!`,
    task: 'Given inputs `a` and `b`, drive six outputs: `out_and`, `out_or`, `out_xor`, `out_nand`, `out_nor`, `out_xnor`.',
    ports: [I('a'), I('b'), O('out_and'), O('out_or'), O('out_xor'), O('out_nand'), O('out_nor'), O('out_xnor')],
    hints: ['NAND is `~(a & b)`.', 'XNOR can be written `~(a ^ b)` or `a ~^ b`.'],
    solution: `module top_module (
  input a, input b,
  output out_and, output out_or, output out_xor,
  output out_nand, output out_nor, output out_xnor
);
  assign out_and  = a & b;
  assign out_or   = a | b;
  assign out_xor  = a ^ b;
  assign out_nand = ~(a & b);
  assign out_nor  = ~(a | b);
  assign out_xnor = ~(a ^ b);
endmodule`,
  },
  {
    id: 'aoi22', track: 'basics', title: 'AOI22 Complex Cell', difficulty: 'Easy',
    summary: 'AND-OR-INVERT: a real single-stage CMOS cell.',
    concept: `CMOS gates are naturally *inverting*. A clever trick in standard-cell design is the **AOI** (AND-OR-INVERT) cell, which computes \`~((a&b) | (c&d))\` in a *single* transistor stage — faster and smaller than separate AND, OR and NOT gates.

You can describe it with an expression, or with **gate primitives** (structural Verilog):

\`\`\`verilog
wire t1, t2;
and g1 (t1, a, b);      // output first, then inputs
and g2 (t2, c, d);
nor g3 (y, t1, t2);
\`\`\`

Intermediate connections are declared with \`wire\`.`,
    task: 'Implement `y = ~((a & b) | (c & d))`. Try writing it with gate primitives and internal wires.',
    ports: [I('a'), I('b'), I('c'), I('d'), O('y')],
    hints: ['Declare two internal wires for the two AND terms.', 'Primitive gates list the output first: `nor g (y, t1, t2);`'],
    solution: `module top_module (input a, input b, input c, input d, output y);
  wire ab, cd;
  and g1 (ab, a, b);
  and g2 (cd, c, d);
  nor g3 (y, ab, cd);
endmodule`,
  },
  {
    id: 'majority', track: 'basics', title: 'TMR Majority Voter', difficulty: 'Easy',
    summary: 'Radiation-hardened design: 2-out-of-3 voting.',
    concept: `Chips in satellites and aircraft use **Triple Modular Redundancy (TMR)**: a critical flip-flop is copied three times, and a **majority voter** picks the value at least two copies agree on. A cosmic-ray bit flip in one copy is outvoted.

The majority function of three bits is true when *any two* are true:

\`y = ab + bc + ac\``,
    task: 'Output `y = 1` when at least two of `a`, `b`, `c` are 1.',
    ports: [I('a'), I('b'), I('c'), O('y')],
    hints: ['OR together the three pairwise ANDs.'],
    solution: `module top_module (input a, input b, input c, output y);
  assign y = (a & b) | (b & c) | (a & c);
endmodule`,
  },

  // ───────────────────────── VECTORS ─────────────────────────
  {
    id: 'bus-split', track: 'vectors', title: 'Bus Splitter', difficulty: 'Easy',
    summary: 'Vectors and part-selects.',
    concept: `A **vector** is a bundle of wires: \`input [15:0] in\` declares 16 bits, numbered 15 (MSB) down to 0 (LSB).

**Part-selects** pick a range of bits:

\`\`\`verilog
wire [7:0] upper = in[15:8];
wire       msb   = in[15];
\`\`\`

The width of the range must match the target — Verilog will silently truncate or zero-extend otherwise (a classic bug!).`,
    task: 'Split the 16-bit bus `in` into its upper byte `hi` and lower byte `lo`.',
    ports: [I('in', 16), O('hi', 8), O('lo', 8)],
    hints: ['`assign hi = in[15:8];`'],
    solution: `module top_module (input [15:0] in, output [7:0] hi, output [7:0] lo);
  assign hi = in[15:8];
  assign lo = in[7:0];
endmodule`,
  },
  {
    id: 'endian-swap', track: 'vectors', title: 'Endianness Swap', difficulty: 'Easy',
    summary: 'Byte-reverse a 32-bit word with concatenation.',
    concept: `Network protocols send the most significant byte first (**big-endian**), while most CPUs store the least significant byte first (**little-endian**). Interface hardware constantly swaps byte order.

The **concatenation** operator \`{ }\` glues vectors together, left part = most significant:

\`\`\`verilog
assign y = {a[3:0], b[3:0]};   // 8 bits: a's nibble on top
\`\`\``,
    task: 'Reverse the byte order of the 32-bit `in`: byte 0 becomes byte 3, byte 1 becomes byte 2, and so on.',
    ports: [I('in', 32), O('out', 32)],
    hints: ['`out = {in[7:0], in[15:8], ...}`'],
    solution: `module top_module (input [31:0] in, output [31:0] out);
  assign out = {in[7:0], in[15:8], in[23:16], in[31:24]};
endmodule`,
  },
  {
    id: 'bit-reverse', track: 'vectors', title: 'Bit Reversal', difficulty: 'Medium',
    summary: 'Procedural for-loops inside always @(*).',
    concept: `Bit reversal is used in FFT hardware to reorder samples. Writing 8 terms by hand is fine — but for 64 bits you want a **loop**.

Loops live inside **procedural blocks**. A combinational block is written \`always @(*)\`, and any signal assigned inside must be declared \`reg\`:

\`\`\`verilog
integer i;
always @(*) begin
  for (i = 0; i < 8; i = i + 1)
    out[i] = in[7 - i];
end
\`\`\`

The loop does **not** run over time — synthesis *unrolls* it into 8 parallel wires.`,
    task: 'Reverse the bit order of the 8-bit `in`: `out[0] = in[7]`, `out[1] = in[6]`, …',
    ports: [I('in', 8), O('out', 8)],
    hints: ['Declare the output as `output reg [7:0] out` if you assign it in an always block.', 'Or use a concatenation of single bits.'],
    solution: `module top_module (input [7:0] in, output reg [7:0] out);
  integer i;
  always @(*) begin
    for (i = 0; i < 8; i = i + 1)
      out[i] = in[7 - i];
  end
endmodule`,
  },
  {
    id: 'sign-extend', track: 'vectors', title: 'Sign Extension', difficulty: 'Easy',
    summary: 'Replication {n{...}} keeps negative numbers negative.',
    concept: `In two's complement, the MSB is the **sign bit**. To widen a signed number without changing its value, copy the sign bit into all new upper bits:

- \`8'b1111_1110\` (−2) → \`16'hFFFE\` (still −2)
- \`8'b0000_0101\` (+5) → \`16'h0005\`

The **replication** operator repeats a pattern: \`{8{in[7]}}\` is eight copies of bit 7.`,
    task: 'Sign-extend the 8-bit `in` to the 16-bit `out`.',
    ports: [I('in', 8), O('out', 16)],
    hints: ['`{ {8{in[7]}}, in }` — note the double braces.'],
    solution: `module top_module (input [7:0] in, output [15:0] out);
  assign out = {{8{in[7]}}, in};
endmodule`,
  },
  {
    id: 'parity', track: 'vectors', title: 'Parity Generator', difficulty: 'Easy',
    summary: 'Reduction operators collapse a vector to one bit.',
    concept: `Parity bits detect single-bit errors on serial links and in memories. **Even parity** chooses the parity bit so the total number of 1s (data + parity) is even — which is just the XOR of all data bits.

**Reduction operators** apply a gate across all bits of one vector:

\`\`\`verilog
^data    // XOR of all bits
&data    // 1 if all bits are 1
|data    // 1 if any bit is 1
\`\`\``,
    task: 'Compute the even-parity bit for the 8-bit `data`.',
    ports: [I('data', 8), O('parity')],
    hints: ['A single reduction XOR does it: `^data`.'],
    solution: `module top_module (input [7:0] data, output parity);
  assign parity = ^data;
endmodule`,
  },
  {
    id: 'bus-flags', track: 'vectors', title: 'Zero & All-Ones Flags', difficulty: 'Easy',
    summary: 'Status flags like a CPU’s Z flag.',
    concept: `CPUs set a **zero flag** after every ALU operation; branch instructions like \`beq\` depend on it. Detecting "all ones" is used for counter terminal-count detection.

Use reduction operators: \`~|v\` is NOR of all bits (1 only if every bit is 0), \`&v\` is AND of all bits.`,
    task: 'For the 16-bit `v`, set `zero` when all bits are 0 and `ones` when all bits are 1.',
    ports: [I('v', 16), O('zero'), O('ones')],
    test: { vectors: [{ v: 0 }, { v: 0xffff }, { v: 1 }, { v: 0x8000 }, { v: 0x7fff }, { v: 0xfffe }, ...Array.from({ length: 60 }, (_, i) => ({ v: (i * 7919 + 13) & 0xffff }))] },
    hints: ['`assign zero = ~|v;`'],
    solution: `module top_module (input [15:0] v, output zero, output ones);
  assign zero = ~|v;
  assign ones = &v;
endmodule`,
  },
  {
    id: 'popcount', track: 'vectors', title: 'Population Count', difficulty: 'Medium',
    summary: 'Count the 1s — width growth in loops.',
    concept: `**Popcount** (Hamming weight) appears in error-correction, cryptography, and neural-network accelerators (binary networks!). RISC-V even has a \`cpop\` instruction.

A loop that accumulates works well:

\`\`\`verilog
always @(*) begin
  count = 0;
  for (i = 0; i < 8; i = i + 1)
    count = count + in[i];
end
\`\`\`

Using **blocking** assignments (\`=\`) here is correct: each iteration uses the value from the previous one. Always give a combinational output a value at the top of the block to avoid **latches**.`,
    task: 'Output `count` = number of 1 bits in the 8-bit `in` (0–8).',
    ports: [I('in', 8), O('count', 4)],
    hints: ['8 ones needs 4 bits of result.', 'Initialise `count = 0;` before the loop.'],
    solution: `module top_module (input [7:0] in, output reg [3:0] count);
  integer i;
  always @(*) begin
    count = 0;
    for (i = 0; i < 8; i = i + 1)
      count = count + in[i];
  end
endmodule`,
  },
  {
    id: 'riscv-imm', track: 'vectors', title: 'RISC-V Immediate Decoder', difficulty: 'Medium',
    summary: 'Real CPU decode logic with concatenation + replication.',
    concept: `RISC-V scatters immediate bits across the 32-bit instruction so that register fields stay in fixed positions. The decoder reassembles and sign-extends them:

- **I-type** (\`addi\`, loads): \`imm[11:0] = instr[31:20]\`
- **S-type** (stores): \`imm[11:5] = instr[31:25]\`, \`imm[4:0] = instr[11:7]\`

Both are sign-extended from bit 31 of the instruction to 32 bits.`,
    task: 'From the 32-bit `instr`, produce the sign-extended 32-bit `imm_i` (I-type) and `imm_s` (S-type).',
    ports: [I('instr', 32), O('imm_i', 32), O('imm_s', 32)],
    hints: ['`imm_i = {{20{instr[31]}}, instr[31:20]}`', 'S-type glues two fields: `instr[31:25]` then `instr[11:7]`.'],
    solution: `module top_module (input [31:0] instr, output [31:0] imm_i, output [31:0] imm_s);
  assign imm_i = {{20{instr[31]}}, instr[31:20]};
  assign imm_s = {{20{instr[31]}}, instr[31:25], instr[11:7]};
endmodule`,
  },

  // ───────────────────────── BUILDING BLOCKS ─────────────────────────
  {
    id: 'mux2', track: 'comb', title: '2:1 Multiplexer (8-bit)', difficulty: 'Easy',
    summary: 'The conditional operator ?:',
    concept: `A **multiplexer** selects one of several inputs. It's the most common block in datapaths — every register file read port and ALU operand is a mux.

The ternary operator describes a 2:1 mux in one line:

\`\`\`verilog
assign y = sel ? b : a;   // sel=1 → b, sel=0 → a
\`\`\``,
    task: 'Output `y = a` when `sel = 0` and `y = b` when `sel = 1`. Both data inputs are 8 bits.',
    ports: [I('sel'), I('a', 8), I('b', 8), O('y', 8)],
    diagram: { mux: 2 },
    hints: ['`assign y = sel ? b : a;`'],
    solution: `module top_module (input sel, input [7:0] a, input [7:0] b, output [7:0] y);
  assign y = sel ? b : a;
endmodule`,
  },
  {
    id: 'mux4', track: 'comb', title: '4:1 Multiplexer with case', difficulty: 'Easy',
    summary: 'case statements inside always @(*).',
    concept: `For more than two inputs, a \`case\` statement is clearer than nested \`?:\`:

\`\`\`verilog
always @(*) begin
  case (sel)
    2'd0: y = d0;
    2'd1: y = d1;
    2'd2: y = d2;
    default: y = d3;
  endcase
end
\`\`\`

Always include a \`default\` (or cover every value): if some case doesn't assign \`y\`, synthesis infers a **latch** to "remember" the old value — almost never what you want.`,
    task: 'Select one of four 4-bit inputs `d0..d3` using the 2-bit `sel`.',
    ports: [I('sel', 2), I('d0', 4), I('d1', 4), I('d2', 4), I('d3', 4), O('y', 4)],
    diagram: { mux: 4 },
    test: { random: true },
    hints: ['Declare `output reg [3:0] y` to assign it in an always block.'],
    solution: `module top_module (
  input [1:0] sel,
  input [3:0] d0, input [3:0] d1, input [3:0] d2, input [3:0] d3,
  output reg [3:0] y
);
  always @(*) begin
    case (sel)
      2'd0: y = d0;
      2'd1: y = d1;
      2'd2: y = d2;
      default: y = d3;
    endcase
  end
endmodule`,
  },
  {
    id: 'mux-wide', track: 'comb', title: '16:1 Nibble Mux', difficulty: 'Medium',
    summary: 'Indexed part-select: in[sel*4 +: 4]',
    concept: `When 16 inputs are packed into one 64-bit bus, a \`case\` with 16 arms is tedious. The **indexed part-select** picks a fixed-width slice at a *variable* position:

\`\`\`verilog
in[base +: 4]   // 4 bits starting at 'base' going up: in[base+3:base]
in[base -: 4]   // 4 bits starting at 'base' going down
\`\`\`

The width (after \`+:\`) must be a constant; the start can be any expression.`,
    task: 'The 64-bit `in` holds sixteen 4-bit values: value *k* is `in[4k+3:4k]`. Output value number `sel`.',
    ports: [I('in', 64), I('sel', 4), O('out', 4)],
    hints: ['Start bit is `sel*4`.'],
    solution: `module top_module (input [63:0] in, input [3:0] sel, output [3:0] out);
  assign out = in[sel*4 +: 4];
endmodule`,
  },
  {
    id: 'decoder3to8', track: 'comb', title: '3-to-8 Decoder', difficulty: 'Easy',
    summary: 'Address decoding with shifts.',
    concept: `A **decoder** turns an n-bit binary code into a one-hot 2ⁿ-bit output. Memory chips use decoders to activate exactly one word-line from an address.

A neat trick: shifting a 1 left by the address produces a one-hot vector:

\`\`\`verilog
assign y = 8'b1 << a;
\`\`\``,
    task: 'When `en = 1`, set only bit `y[a]` high. When `en = 0`, all outputs are 0.',
    ports: [I('en'), I('a', 3), O('y', 8)],
    hints: ['Combine the shift trick with a `?:` on `en`.'],
    solution: `module top_module (input en, input [2:0] a, output [7:0] y);
  assign y = en ? (8'b1 << a) : 8'b0;
endmodule`,
  },
  {
    id: 'prio-enc', track: 'comb', title: '8-bit Priority Encoder', difficulty: 'Medium',
    summary: 'Interrupt controllers pick the highest request.',
    concept: `An **interrupt controller** receives many requests at once and must service the most important one. A **priority encoder** outputs the index of the highest-priority (here: highest-numbered) set bit.

\`casez\` treats \`?\` as don't-care, which is perfect for priority logic:

\`\`\`verilog
casez (req)
  8'b1???????: idx = 7;
  8'b01??????: idx = 6;
  ...
endcase
\`\`\`

Alternatively, a loop that scans from LSB to MSB lets later (higher) bits overwrite earlier ones.`,
    task: '`idx` = position of the highest set bit in `req`, and `valid = 1` if any bit is set. If `req == 0`, output `idx = 0`, `valid = 0`.',
    ports: [I('req', 8), O('idx', 3), O('valid')],
    hints: ['`valid` is just `|req`.', 'A for-loop from 0 to 7 that assigns `idx = i` when `req[i]` is set gives the highest index.'],
    solution: `module top_module (input [7:0] req, output reg [2:0] idx, output valid);
  integer i;
  assign valid = |req;
  always @(*) begin
    idx = 3'd0;
    for (i = 0; i < 8; i = i + 1)
      if (req[i]) idx = i;
  end
endmodule`,
  },
  {
    id: 'seven-seg', track: 'comb', title: 'Hex to 7-Segment Decoder', difficulty: 'Medium',
    summary: 'Drive a real FPGA-board display.',
    concept: `Every FPGA dev board has seven-segment displays. Each digit has segments **a–g**:

\`\`\`
   aaa
  f   b
   ggg
  e   c
   ddd
\`\`\`

Most boards use **common-anode** displays, so segments are **active-low**: writing 0 lights a segment. A \`case\` statement acting as a lookup table (ROM) is the cleanest way to write this.`,
    task: 'Convert `hex` (0–F) to `seg[6:0] = {g,f,e,d,c,b,a}`, **active-low**. Use the standard glyphs: `0 1 2 3 4 5 6 7 8 9 A b C d E F`.\n\nExample: `0` lights a–f, so `seg = 7\'b1000000`.',
    ports: [I('hex', 4), O('seg', 7)],
    hints: ['Write each digit as active-high first, then invert.', "'1' lights b and c → active-low 7'b1111001."],
    solution: `module top_module (input [3:0] hex, output reg [6:0] seg);
  always @(*) begin
    case (hex)            // gfedcba (0 = on)
      4'h0: seg = 7'b1000000;
      4'h1: seg = 7'b1111001;
      4'h2: seg = 7'b0100100;
      4'h3: seg = 7'b0110000;
      4'h4: seg = 7'b0011001;
      4'h5: seg = 7'b0010010;
      4'h6: seg = 7'b0000010;
      4'h7: seg = 7'b1111000;
      4'h8: seg = 7'b0000000;
      4'h9: seg = 7'b0010000;
      4'hA: seg = 7'b0001000;
      4'hB: seg = 7'b0000011;
      4'hC: seg = 7'b1000110;
      4'hD: seg = 7'b0100001;
      4'hE: seg = 7'b0000110;
      default: seg = 7'b0001110;
    endcase
  end
endmodule`,
  },
  {
    id: 'bin2gray', track: 'comb', title: 'Binary to Gray Code', difficulty: 'Easy',
    summary: 'Used by every asynchronous FIFO.',
    concept: `In **Gray code**, consecutive values differ in exactly one bit. That makes it safe to pass counters between clock domains: if a reading catches a value mid-change, it's off by at most one.

Conversion is a single XOR with a shifted copy:

\`gray = bin ^ (bin >> 1)\``,
    task: 'Convert the 8-bit binary `bin` to Gray code `gray`.',
    ports: [I('bin', 8), O('gray', 8)],
    hints: ['`assign gray = bin ^ (bin >> 1);`'],
    solution: `module top_module (input [7:0] bin, output [7:0] gray);
  assign gray = bin ^ (bin >> 1);
endmodule`,
  },
  {
    id: 'gray2bin', track: 'comb', title: 'Gray to Binary', difficulty: 'Medium',
    summary: 'Prefix-XOR: each bit depends on all higher bits.',
    concept: `Going back is harder: each binary bit is the XOR of **all** Gray bits from the MSB down to that position:

\`bin[i] = gray[7] ^ gray[6] ^ ... ^ gray[i]\`

A reduction XOR on a shifted value expresses this neatly: \`bin[i] = ^(gray >> i)\`.`,
    task: 'Convert the 8-bit Gray code `gray` back to binary `bin`.',
    ports: [I('gray', 8), O('bin', 8)],
    hints: ['Loop i = 0..7: `bin[i] = ^(gray >> i);`', 'Or build it MSB-first: `bin[7] = gray[7]; bin[i] = bin[i+1] ^ gray[i];`'],
    solution: `module top_module (input [7:0] gray, output reg [7:0] bin);
  integer i;
  always @(*) begin
    for (i = 0; i < 8; i = i + 1)
      bin[i] = ^(gray >> i);
  end
endmodule`,
  },
  {
    id: 'comparator', track: 'comb', title: '4-bit Magnitude Comparator', difficulty: 'Easy',
    summary: 'Relational operators produce 1-bit results.',
    concept: `Relational operators (\`<\`, \`>\`, \`==\`, \`<=\` …) compare two values and return a single bit. Vectors are **unsigned** by default — \`4'b1111\` is 15, not −1. (Declare \`input signed [3:0] a\` for signed comparisons.)`,
    task: 'Compare unsigned 4-bit `a` and `b`. Exactly one of `gt`, `eq`, `lt` is 1.',
    ports: [I('a', 4), I('b', 4), O('gt'), O('eq'), O('lt')],
    hints: ['Three assigns: `gt = a > b;` …'],
    solution: `module top_module (input [3:0] a, input [3:0] b, output gt, output eq, output lt);
  assign gt = a > b;
  assign eq = a == b;
  assign lt = a < b;
endmodule`,
  },
  {
    id: 'thermometer', track: 'comb', title: 'Thermometer Encoder', difficulty: 'Medium',
    summary: 'Flash ADCs and DACs speak thermometer code.',
    concept: `A **thermometer code** sets the lowest *N* bits: 3 → \`0000111\`. Flash ADCs produce it naturally (a comparator per level), and current-steering DACs consume it to avoid glitches.

Trick: \`(1 << N) - 1\` gives N ones.`,
    task: 'Convert the 3-bit `bin` (0–7) into the 7-bit thermometer code `therm` with the lowest `bin` bits set.',
    ports: [I('bin', 3), O('therm', 7)],
    hints: ["`(8'd1 << bin) - 1` — be careful about the width of the intermediate result."],
    solution: `module top_module (input [2:0] bin, output [6:0] therm);
  assign therm = (8'd1 << bin) - 8'd1;
endmodule`,
  },

  // ───────────────────────── ARITHMETIC ─────────────────────────
  {
    id: 'half-adder', track: 'arith', title: 'Half Adder', difficulty: 'Easy',
    summary: 'Sum = XOR, carry = AND.',
    concept: `Adding two bits gives a 2-bit result: the **sum** (XOR) and the **carry** (AND).

| a | b | carry | sum |
|---|---|---|---|
| 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 |
| 1 | 0 | 0 | 1 |
| 1 | 1 | 1 | 0 |`,
    task: 'Build a half adder with outputs `sum` and `cout`.',
    ports: [I('a'), I('b'), O('sum'), O('cout')],
    hints: ['Or in one line: `assign {cout, sum} = a + b;`'],
    solution: `module top_module (input a, input b, output sum, output cout);
  assign sum  = a ^ b;
  assign cout = a & b;
endmodule`,
  },
  {
    id: 'full-adder', track: 'arith', title: 'Full Adder', difficulty: 'Easy',
    summary: 'The building block of every adder.',
    concept: `A full adder adds three bits (a, b and a carry-in):

- \`sum  = a ^ b ^ cin\`
- \`cout = (a & b) | (cin & (a ^ b))\`

Chaining full adders builds a ripple-carry adder. In real chips, the carry path is the critical timing path, which is why faster designs (carry-lookahead, Kogge-Stone) exist.`,
    task: 'Implement a full adder.',
    ports: [I('a'), I('b'), I('cin'), O('sum'), O('cout')],
    hints: ['`assign {cout, sum} = a + b + cin;` also works — the LHS concatenation is 2 bits wide, so the addition keeps the carry.'],
    solution: `module top_module (input a, input b, input cin, output sum, output cout);
  assign sum  = a ^ b ^ cin;
  assign cout = (a & b) | (cin & (a ^ b));
endmodule`,
  },
  {
    id: 'rca4', track: 'arith', title: 'Ripple-Carry Adder (Hierarchy)', difficulty: 'Medium',
    summary: 'Instantiate modules inside modules.',
    concept: `Big designs are built **hierarchically**. Define a \`full_adder\` module once, then **instantiate** it four times:

\`\`\`verilog
full_adder fa0 (.a(a[0]), .b(b[0]), .cin(cin),  .sum(sum[0]), .cout(c1));
full_adder fa1 (.a(a[1]), .b(b[1]), .cin(c1),   .sum(sum[1]), .cout(c2));
\`\`\`

Use **named port connections** (\`.port(signal)\`) — positional connections are a common source of bugs. You can also use a \`generate for\` loop to create the instances.`,
    task: 'Build a 4-bit adder (`sum`, `cout`) from four `full_adder` instances. Define the `full_adder` module in the same file.',
    ports: [I('a', 4), I('b', 4), I('cin'), O('sum', 4), O('cout')],
    starter: `module full_adder (input a, input b, input cin, output sum, output cout);
  // write the full adder
endmodule

module top_module (
  input  [3:0] a,
  input  [3:0] b,
  input        cin,
  output [3:0] sum,
  output       cout
);
  wire c1, c2, c3;
  // instantiate four full_adders

endmodule`,
    hints: ['Declare internal carry wires `c1, c2, c3`.', 'The last adder’s carry-out is `cout`.'],
    solution: `module full_adder (input a, input b, input cin, output sum, output cout);
  assign sum  = a ^ b ^ cin;
  assign cout = (a & b) | (cin & (a ^ b));
endmodule

module top_module (
  input  [3:0] a, input [3:0] b, input cin,
  output [3:0] sum, output cout
);
  wire c1, c2, c3;
  full_adder fa0 (.a(a[0]), .b(b[0]), .cin(cin), .sum(sum[0]), .cout(c1));
  full_adder fa1 (.a(a[1]), .b(b[1]), .cin(c1),  .sum(sum[1]), .cout(c2));
  full_adder fa2 (.a(a[2]), .b(b[2]), .cin(c2),  .sum(sum[2]), .cout(c3));
  full_adder fa3 (.a(a[3]), .b(b[3]), .cin(c3),  .sum(sum[3]), .cout(cout));
endmodule`,
  },
  {
    id: 'addsub', track: 'arith', title: 'Adder/Subtractor with Overflow', difficulty: 'Medium',
    summary: 'Two’s complement subtraction and the V flag.',
    concept: `Subtraction reuses the adder: \`a - b = a + ~b + 1\`. A single \`sub\` control bit inverts b and feeds the +1 in as carry-in.

**Signed overflow** happens when the true result doesn't fit in 8 signed bits. It occurs only when both operands (as seen by the adder) have the **same sign** but the result has a **different** sign:

\`ovf = (A[7] == B[7]) && (y[7] != A[7])\`, where B is \`b\` or \`~b\`.`,
    task: 'When `sub = 0`, `y = a + b`; when `sub = 1`, `y = a - b` (8-bit, wrap-around). Set `ovf` when the result overflows as a **signed** operation.',
    ports: [I('a', 8), I('b', 8), I('sub'), O('y', 8), O('ovf')],
    hints: ['Let `bb = sub ? ~b : b;` then `y = a + bb + sub;`', 'Use `bb[7]` (not `b[7]`) in the overflow formula.'],
    solution: `module top_module (input [7:0] a, input [7:0] b, input sub, output [7:0] y, output ovf);
  wire [7:0] bb = sub ? ~b : b;
  assign y   = a + bb + sub;
  assign ovf = (a[7] == bb[7]) && (y[7] != a[7]);
endmodule`,
  },
  {
    id: 'alu8', track: 'arith', title: '8-bit ALU', difficulty: 'Medium',
    summary: 'The arithmetic heart of a CPU.',
    concept: `An **ALU** (Arithmetic Logic Unit) performs the operation selected by an opcode. It is basically several functional units feeding one big multiplexer.

\`\`\`verilog
always @(*) begin
  case (op)
    3'b000: y = a + b;
    ...
  endcase
end
assign zero = (y == 0);
\`\`\`

For **SLT** (set-less-than, signed), compare with \`$signed(a) < $signed(b)\`.`,
    task: `Implement the ALU below. \`zero\` is 1 when \`y == 0\`.

| op | operation |
|---|---|
| 000 | a + b |
| 001 | a − b |
| 010 | a AND b |
| 011 | a OR b |
| 100 | a XOR b |
| 101 | SLT: 1 if a < b (signed), else 0 |
| 110 | a << b[2:0] |
| 111 | a >> b[2:0] (logical) |`,
    ports: [I('op', 3), I('a', 8), I('b', 8), O('y', 8), O('zero')],
    hints: ['`$signed(a) < $signed(b)` gives a 1-bit result; assign it to `y` (it zero-extends).'],
    solution: `module top_module (input [2:0] op, input [7:0] a, input [7:0] b, output reg [7:0] y, output zero);
  always @(*) begin
    case (op)
      3'b000: y = a + b;
      3'b001: y = a - b;
      3'b010: y = a & b;
      3'b011: y = a | b;
      3'b100: y = a ^ b;
      3'b101: y = ($signed(a) < $signed(b)) ? 8'd1 : 8'd0;
      3'b110: y = a << b[2:0];
      default: y = a >> b[2:0];
    endcase
  end
  assign zero = (y == 8'd0);
endmodule`,
  },
  {
    id: 'mult4', track: 'arith', title: '4×4 Unsigned Multiplier', difficulty: 'Easy',
    summary: 'Result width = sum of operand widths.',
    concept: `Multiplying an N-bit by an M-bit number needs **N+M** result bits (15 × 15 = 225 needs 8 bits).

Verilog sizes an expression using the **largest width in the context** — including the left-hand side. So with an 8-bit target, \`p = a * b\` keeps all 8 bits. If you multiply into a 4-bit wire first, the top bits are lost silently!`,
    task: 'Output the 8-bit product `p = a × b` of two unsigned 4-bit numbers.',
    ports: [I('a', 4), I('b', 4), O('p', 8)],
    hints: ['`assign p = a * b;` works because `p` is 8 bits.'],
    solution: `module top_module (input [3:0] a, input [3:0] b, output [7:0] p);
  assign p = a * b;
endmodule`,
  },
  {
    id: 'abs8', track: 'arith', title: 'Absolute Value', difficulty: 'Easy',
    summary: 'Two’s complement negation.',
    concept: `To negate a two's complement number, invert all bits and add 1: \`-x = ~x + 1\`. The sign bit tells you whether the input is negative.

Edge case: the most negative value −128 has no positive 8-bit counterpart; \`-(-128)\` wraps back to \`8'h80\`. Hardware simply produces \`8'h80\` (which is 128 if read as unsigned).`,
    task: 'Treat `in` as a signed 8-bit number. Output its absolute value `out` (for −128, output `8\'h80`).',
    ports: [I('in', 8), O('out', 8)],
    hints: ['`assign out = in[7] ? -in : in;`'],
    solution: `module top_module (input [7:0] in, output [7:0] out);
  assign out = in[7] ? (~in + 8'd1) : in;
endmodule`,
  },
  {
    id: 'sat-add', track: 'arith', title: 'Saturating Adder (DSP)', difficulty: 'Medium',
    summary: 'Clamp instead of wrap — audio & image processing.',
    concept: `In audio or image processing, wrap-around is terrible: a bright pixel (250) plus 10 would become a dark 4. DSP hardware **saturates** — it clamps at the maximum.

Compute the sum with one extra bit, then check that carry bit:

\`\`\`verilog
wire [8:0] s = a + b;      // 9-bit sum
assign y = s[8] ? 8'hFF : s[7:0];
\`\`\``,
    task: 'Add two unsigned 8-bit numbers; if the result exceeds 255, output 255.',
    ports: [I('a', 8), I('b', 8), O('y', 8)],
    hints: ['Use a 9-bit intermediate sum.'],
    solution: `module top_module (input [7:0] a, input [7:0] b, output [7:0] y);
  wire [8:0] s = a + b;
  assign y = s[8] ? 8'hFF : s[7:0];
endmodule`,
  },
  {
    id: 'barrel-rot', track: 'arith', title: 'Barrel Rotator', difficulty: 'Medium',
    summary: 'Rotate in a single cycle.',
    concept: `A **barrel shifter** shifts by any amount in one clock cycle using log₂(N) stages of muxes (shift by 1, by 2, by 4…). Rotation feeds the bits that fall off one end back into the other.

A compact Verilog trick: duplicate the data, shift, and keep the upper half:

\`\`\`verilog
wire [15:0] dd = {data, data} << amt;
assign out = dd[15:8];
\`\`\``,
    task: 'Rotate the 8-bit `data` **left** by `amt` (0–7) positions.',
    ports: [I('data', 8), I('amt', 3), O('out', 8)],
    hints: ['Or: `(data << amt) | (data >> (8 - amt))`.'],
    solution: `module top_module (input [7:0] data, input [2:0] amt, output [7:0] out);
  wire [15:0] dd = {data, data} << amt;
  assign out = dd[15:8];
endmodule`,
  },
  {
    id: 'bcd-add', track: 'arith', title: 'BCD Digit Adder', difficulty: 'Hard',
    summary: 'Decimal arithmetic for calculators & clocks.',
    concept: `**BCD** stores each decimal digit in 4 bits (0–9). Calculators, digital clocks and financial hardware use it to avoid binary↔decimal conversion errors.

Add the digits in binary; if the result is greater than 9, add **6** to skip the six unused codes (10–15) and produce a carry:

\`\`\`
  7 + 5 = 12 (0b1100) > 9 → 12 + 6 = 18 = 0b1_0010 → carry 1, digit 2
\`\`\``,
    task: 'Inputs `a`, `b` are BCD digits (0–9) and `cin` is a carry-in. Output the BCD digit `sum` and `cout`.',
    ports: [I('a', 4), I('b', 4), I('cin'), O('sum', 4), O('cout')],
    test: { random: true, inputs: { a: { max: 9 }, b: { max: 9 }, cin: { max: 1 } } },
    hints: ['Compute a 5-bit binary sum `t = a + b + cin`.', 'If `t > 9`: `cout = 1`, `sum = t + 6` (lower 4 bits).'],
    solution: `module top_module (input [3:0] a, input [3:0] b, input cin, output [3:0] sum, output cout);
  wire [4:0] t = a + b + cin;
  assign cout = (t > 5'd9);
  assign sum  = cout ? (t + 5'd6) : t;
endmodule`,
  },
];
