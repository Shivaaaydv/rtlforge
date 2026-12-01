import { byId } from '../src/data/index.js';
import { checkProblem } from '../src/engine/index.js';
const cases = [
 ['full-adder', true, `module top_module(input a,b,cin, output sum,cout); assign {cout,sum} = a+b+cin; endmodule`],
 ['full-adder', false, `module top_module(input a,b,cin, output sum,cout); assign sum = a^b; assign cout = a&b; endmodule`],
 ['bit-reverse', true, `module top_module(input [7:0] in, output [7:0] out); assign out = {in[0],in[1],in[2],in[3],in[4],in[5],in[6],in[7]}; endmodule`],
 ['bit-reverse', true, `module top_module(input [7:0] in, output [7:0] out); genvar i; generate for (i=0;i<8;i=i+1) begin : g assign out[i] = in[7-i]; end endgenerate endmodule`],
 ['gray2bin', true, `module top_module(input [7:0] gray, output reg [7:0] bin); integer i; always @* begin bin[7]=gray[7]; for(i=6;i>=0;i=i-1) bin[i]=bin[i+1]^gray[i]; end endmodule`],
 ['thermometer', true, `module top_module(input [2:0] bin, output reg [6:0] therm); always @(*) case(bin) 0: therm=0; 1: therm=7'b1; 2: therm=7'b11; 3: therm=7'b111; 4: therm=7'b1111; 5: therm=7'b11111; 6: therm=7'b111111; 7: therm=7'h7f; endcase endmodule`],
 ['thermometer', false, `module top_module(input [2:0] bin, output [6:0] therm); assign therm = (1 << bin); endmodule`],
 ['alu8', true, `module top_module(input [2:0] op, input [7:0] a,b, output reg [7:0] y, output zero); always @* case(op) 0:y=a+b; 1:y=a-b; 2:y=a&b; 3:y=a|b; 4:y=a^b; 5:y=$signed(a)<$signed(b); 6:y=a<<b[2:0]; 7:y=a>>b[2:0]; endcase assign zero = ~|y; endmodule`],
 ['alu8', false, `module top_module(input [2:0] op, input [7:0] a,b, output reg [7:0] y, output zero); always @* case(op) 0:y=a+b; 1:y=a-b; 2:y=a&b; 3:y=a|b; 4:y=a^b; 5:y=a<b; 6:y=a<<b[2:0]; 7:y=a>>b[2:0]; endcase assign zero = ~|y; endmodule`],
 ['addsub', true, `module top_module(input [7:0] a,b, input sub, output [7:0] y, output ovf); wire signed [8:0] r = sub ? $signed(a) - $signed(b) : $signed(a) + $signed(b); assign y = r[7:0]; assign ovf = r[8] != r[7]; endmodule`],
 ['decoder3to8', true, `module top_module(input en, input [2:0] a, output reg [7:0] y); always @(*) begin y = 0; if (en) y[a] = 1'b1; end endmodule`],
 ['prio-enc', true, `module top_module(input [7:0] req, output reg [2:0] idx, output reg valid); always @* begin valid=1; casez(req) 8'b1???????: idx=7; 8'b01??????: idx=6; 8'b001?????: idx=5; 8'b0001????: idx=4; 8'b00001???: idx=3; 8'b000001??: idx=2; 8'b0000001?: idx=1; 8'b00000001: idx=0; default: begin idx=0; valid=0; end endcase end endmodule`],
 ['bcd-add', true, `module top_module(input [3:0] a,b, input cin, output reg [3:0] sum, output reg cout); reg [4:0] t; always @* begin t = a+b+cin; if (t>9) begin t = t+6; cout=1; end else cout=0; sum=t[3:0]; end endmodule`],
 ['seq-1011', true, `module top_module(input clk, reset, in, output reg det); reg [3:0] sh; always @(posedge clk) if (reset) sh <= 0; else sh <= {sh[2:0], in}; always @* det = ({sh[2:0], in} == 4'b1011) && 1; endmodule`],
 ['sync2ff', false, `module top_module(input clk, reset, async_in, output reg sync_out); reg s1; always @(posedge clk) if (reset) begin s1=0; sync_out=0; end else begin s1 = async_in; sync_out = s1; end endmodule`],
 ['reg-async-rst', false, `module top_module(input clk, rst_n, input [7:0] d, output reg [7:0] q); always @(posedge clk) if (!rst_n) q <= 0; else q <= d; endmodule`],
 ['counter4', false, `module top_module(input clk, reset, output reg [3:0] q); always @(posedge clk or posedge reset) if (reset) q <= 0; else q <= q + 1; endmodule`],
 ['sync-fifo', true, `module top_module(input clk, reset, wr_en, input [7:0] wr_data, input rd_en, output reg [7:0] rd_data, output full, empty);
   reg [7:0] m [0:7]; reg [3:0] wp, rp;
   assign empty = wp == rp; assign full = (wp[2:0] == rp[2:0]) && (wp[3] != rp[3]);
   always @(posedge clk) if (reset) begin wp<=0; rp<=0; rd_data<=0; end else begin
     if (wr_en && !full) begin m[wp[2:0]] <= wr_data; wp <= wp + 1; end
     if (rd_en && !empty) begin rd_data <= m[rp[2:0]]; rp <= rp + 1; end
   end endmodule`],
 ['sync-fifo', false, `module top_module(input clk, reset, wr_en, input [7:0] wr_data, input rd_en, output reg [7:0] rd_data, output full, empty);
   reg [7:0] m [0:7]; reg [2:0] wp, rp;
   assign empty = wp == rp; assign full = (wp+1) == rp;
   always @(posedge clk) if (reset) begin wp<=0; rp<=0; rd_data<=0; end else begin
     if (wr_en && !full) begin m[wp] <= wr_data; wp <= wp + 1; end
     if (rd_en && !empty) begin rd_data <= m[rp]; rp <= rp + 1; end
   end endmodule`],
 ['mac', false, `module top_module(input clk, reset, clear, en, input [7:0] a,b, output reg [19:0] acc); wire [7:0] p = a*b; always @(posedge clk) if (reset||clear) acc<=0; else if (en) acc <= acc + p; endmodule`],
 ['traffic', true, `module top_module(input clk, reset, output [2:0] light); reg [3:0] t; always @(posedge clk) if (reset || t==8) t<=0; else t<=t+1; assign light = t<4 ? 3'b001 : t<6 ? 3'b010 : 3'b100; endmodule`],
 ['rca4', true, `module fa(input a,b,c, output s, co); assign {co,s}=a+b+c; endmodule
 module top_module(input [3:0] a,b, input cin, output [3:0] sum, output cout); wire [4:0] c; assign c[0]=cin; genvar i;
 generate for(i=0;i<4;i=i+1) begin: st fa u(.a(a[i]),.b(b[i]),.c(c[i]),.s(sum[i]),.co(c[i+1])); end endgenerate assign cout=c[4]; endmodule`],
 ['moving-avg', false, `module top_module(input clk, reset, input [7:0] x, output [7:0] y); reg [7:0] s0,s1,s2,s3; always @(posedge clk) if (reset) begin s0<=0;s1<=0;s2<=0;s3<=0; end else begin s0<=x;s1<=s0;s2<=s1;s3<=s2; end wire [7:0] sum = s0+s1+s2+s3; assign y = sum>>2; endmodule`],
 ['regfile', true, `module top_module(input clk, we, input [2:0] waddr, input [7:0] wdata, input [2:0] raddr1, raddr2, output reg [7:0] rdata1, rdata2);
   reg [7:0] r1,r2,r3,r4,r5,r6,r7;
   always @(posedge clk) if (we) case (waddr) 1:r1<=wdata; 2:r2<=wdata; 3:r3<=wdata; 4:r4<=wdata; 5:r5<=wdata; 6:r6<=wdata; 7:r7<=wdata; endcase
   function [7:0] rd(input [2:0] a); case (a) 0: rd=0; 1: rd=r1; 2: rd=r2; 3: rd=r3; 4: rd=r4; 5: rd=r5; 6: rd=r6; default: rd=r7; endcase endfunction
   always @* begin rdata1 = rd(raddr1); rdata2 = rd(raddr2); end endmodule`],
];
let fails = 0;
for (const [id, expect, code] of cases) {
  const r = checkProblem(byId.get(id), code);
  const got = r.status === 'pass';
  if (got !== expect) fails++;
  console.log(`${got === expect ? 'ok  ' : 'FAIL'} ${id.padEnd(14)} expect=${expect?'pass':'fail'} got=${r.status} mm=${r.mismatches}/${r.total} ${r.errors?.[0]?.msg ?? ''}`);
}
console.log('failures', fails);
