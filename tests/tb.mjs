import { runSimulation } from '../src/engine/index.js';
const code = `
\`timescale 1ns/1ps
\`define WIDTH 8
module ram #(parameter AW=4, DW=\`WIDTH)(input clk, we, input [AW-1:0] addr, input [DW-1:0] din, output reg [DW-1:0] dout);
  reg [DW-1:0] mem [0:(1<<AW)-1];
  integer k;
  initial for (k=0;k<(1<<AW);k=k+1) mem[k] = k*3;
  always @(posedge clk) begin if (we) mem[addr] <= din; dout <= mem[addr]; end
endmodule
module tb;
  reg clk = 0; reg we = 0; reg [3:0] addr = 0; reg [7:0] din = 0; wire [7:0] dout;
  ram #(.AW(4)) u (.clk(clk), .we(we), .addr(addr), .din(din), .dout(dout));
  initial forever #5 clk = ~clk;
  function [7:0] sq(input [7:0] x); sq = x * x; endfunction
  task write(input [3:0] a, input [7:0] d);
    begin @(negedge clk); we = 1; addr = a; din = d; @(negedge clk); we = 0; end
  endtask
  initial begin
    $monitor("t=%0t addr=%h dout=%d", $time, addr, dout);
    write(4'd2, sq(5));
    addr = 2; repeat (2) @(posedge clk);
    wait (dout == 25) $display("got 25 at %0t", $time);
    $display("neg: %0d %b %h", -8'sd3, -4'sd1, 16'hBEEF >> 4);
    $display("cmp signed %b unsigned %b", (-3 < 2), (4'b1111 > 4'd2));
    #1 $finish;
  end
endmodule`;
const r = runSimulation(code);
console.log(r.ok, r.errors, r.warnings);
console.log(r.output.map(o=>o.text).join('\n'));
const e = runSimulation('module t; reg a; initial begin a = 1; b = 2; end endmodule'); console.log(e.errors);
const e2 = runSimulation('module t; wire a, b; assign a = ~b; assign b = a; initial #10 $finish; endmodule'); console.log(e2.ok, e2.errors, e2.output);
const e3 = runSimulation('module t; reg a; always a = ~a; endmodule'); console.log(e3.errors);
const e4 = runSimulation('module t; reg a=0; always @(*) a = ~a; initial #10 $finish; endmodule'); console.log(e4.ok, e4.errors);
const e5 = runSimulation('module t; reg [3:0] a; initial begin a = 4\'b1x0z; $display("%b %h %d", a, a, a); end endmodule'); console.log(e5.output);
