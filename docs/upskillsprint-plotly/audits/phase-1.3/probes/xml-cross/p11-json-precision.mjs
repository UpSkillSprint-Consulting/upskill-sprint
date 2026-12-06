// XS probe 11: JSON number policy, one lexeme at a time (reader) vs the typing grammar used for text.
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const JR=await import('file://'+ROOT+'/pyplot/core/ingest/json-reader.mjs');
for(const lex of ['0.30000000000000001','0.12345678901234567','1.0000000000000001','0.1234567890123457','9.999999999999999e22','1e23','123456789012345678e-2','0.1','100000000000000000000.0','1E+2','5e-324','2.2250738585072011e-308']){
 let r;try{const v=JR.parseJsonText(lex);r={ok:true,value:v,roundTrip:String(v)};}catch(e){r={ok:false,code:e.code,msg:e.message};}
 console.log(JSON.stringify({lex,digits:lex.replace(/[eE].*/,'').replace(/[-.]/g,'').replace(/^0+/,'').replace(/0+$/,'').length,...r}));
}
