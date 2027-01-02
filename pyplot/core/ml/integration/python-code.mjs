// Writes values and calls as Python. Everything that comes from a project passes through `literal`, so a column name can never become code.
import {refuse} from '../contracts/base.mjs';

const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/,KEYWORDS=new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
/** Libraries that a step or a measure may come from, and the short functions that a slice brings itself. */
const LIBRARIES=['sklearn','numpy','scipy'],HELPER='helper',PREFIX='helper_',LIBRARY='library_';
/** JSON text is also a Python string: every quote, backslash and line break is escaped. */
export function literal(value,indent=0){
 if(value===null)return 'None';
 if(typeof value==='boolean')return value?'True':'False';
 if(typeof value==='number'){if(!Number.isFinite(value))refuse('invalid','A value cannot be written as Python');return Object.is(value,-0)?'-0.0':String(value);}
 if(typeof value==='string')return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));
 const list=Array.isArray(value);
 if(!list&&Object.getPrototypeOf(value)!==Object.prototype)refuse('invalid','A value cannot be written as Python');
 const items=list?value.map(item=>literal(item,indent+4)):Object.entries(value).map(([key,item])=>`${literal(key)}: ${literal(item,indent+4)}`),[open,close]=list?'[]':'{}',line=open+items.join(', ')+close;
 if(!items.length||line.length<110-indent&&!line.includes('\n'))return line;
 const pad=' '.repeat(indent+4);return `${open}\n${items.map(item=>pad+item).join(',\n')},\n${' '.repeat(indent)}${close}`;
}
/** A call to a library, or the thing itself with `use`. Arguments are plain values, other calls, or `setting(step, key)`. */
export const call=(from,name,args={})=>Object.freeze({call:from,name,args:Object.freeze({...args})});
export const use=(from,name)=>Object.freeze({use:from,name});
export const setting=(step,key)=>Object.freeze({setting:[step,key]});
/** Names that start like this are made by the exporter. Nothing else may have one, or it could stand in front of a made one without a word. */
const MADE=new RegExp(`^(?:${PREFIX}|${LIBRARY})`);
/** The name under which a library part is written. */
export const libraryName=(name,taken)=>taken.has(name)?LIBRARY+name:name;
/**
 * Turns a tree of calls into Python text. `imports` collects what has to be imported. A library part whose name is in `taken` is imported under another
 * one: the shared code has a `mean` of its own, for example.
 */
export function expression(tree,imports,taken=new Set()){
 if(Array.isArray(tree))return `[${tree.map(item=>expression(item,imports,taken)).join(', ')}]`;
 if(tree===null||typeof tree!=='object')return literal(tree);
 if(tree.setting)return `settings[${literal(tree.setting[0])}][${literal(tree.setting[1])}]`;
 const from=tree.call??tree.use,{name}=tree;
 if(from===HELPER?!NAME.test(name):typeof from!=='string'||from.split('.').some(part=>!NAME.test(part)||KEYWORDS.has(part))||!LIBRARIES.includes(from.split('.')[0])||!NAME.test(name)||KEYWORDS.has(name)||MADE.test(name))refuse('invalid','A step uses something that is not allowed in a Python file');
 const key=from===HELPER?PREFIX+name:name,written=from===HELPER?key:libraryName(name,taken);
 if(imports.get(key)&&imports.get(key)!==from)refuse('invalid',`Two steps need a different "${name}"`);
 imports.set(key,from);
 if(tree.use)return written;
 const args=Object.entries(tree.args).map(([key,value])=>{if(!NAME.test(key)||KEYWORDS.has(key))refuse('invalid','A step has a setting that is not allowed');return `${key}=${expression(value,imports,taken)}`;});
 return `${written}(${args.join(', ')})`;
}
/** What Python itself offers to a function of a slice. Everything that reaches outside of a calculation is missing on purpose. */
const BUILT_IN='abs all any bool dict divmod enumerate filter float frozenset int isinstance issubclass iter len list map max min next object pow print property range repr reversed round set slice sorted staticmethod str sum super tuple type zip Exception ArithmeticError OverflowError TypeError ValueError ZeroDivisionError'.split(' ');
/** Other names of Python that the shared code may use. A library part with such a name is written under another one. */
const ALSO_TAKEN='ascii bin breakpoint bytearray bytes callable chr classmethod complex copyright credits delattr dir exit format hash help hex id license memoryview oct ord quit vars BaseException FileNotFoundError IndexError KeyError OSError RuntimeError StopIteration SystemExit UnicodeDecodeError'.split(' ');
/** Parts of numpy that touch files or change how all of numpy behaves. */
const NUMPY_OUTSIDE=new Set('save savez savez_compressed savetxt load loadtxt genfromtxt fromfile memmap DataSource random seterr seterrcall setbufsize set_printoptions printoptions lib core ctypeslib testing f2py'.split(' '));
/** Words that are refused anywhere in Python that a slice writes: statements and names that reach outside, and the insides of Python. */
const NEVER=/\b(?:import|exec|eval|open|compile|globals|locals|getattr|setattr|delattr|vars|input|global|nonlocal|async|await|get_ipython|tofile|dump|dumps|setflags|(?:gi|cr|ag|tb)_(?:frame|code|next)|f_(?:globals|locals|back|builtins))\b|__|[^\n\x20-\x7e]|\\\n/;
/** Every name that the shared code, the code around the model or Python itself uses somewhere. `shared` is that code as text. */
export const takenNames=shared=>new Set([...BUILT_IN,...ALSO_TAKEN,...shared.flatMap(code=>code.match(/[A-Za-z_]\w*/g)??[])]);
/**
 * Splits plain Python into logical lines of tokens, each {kind, text, at, depth}. An expression inside an f-string becomes tokens too, in brackets of
 * its own. Anything unusual is refused, so nothing can hide in a part that this does not understand.
 */
function linesOf(code,fail){
 const lines=[];let line=[],depth=0,at=0,indent=0,fresh=true;
 const push=(kind,text,place,more={})=>line.push({kind,text,at:place,depth,...more});
 const text=()=>{
  const [,mark,quote]=/^([A-Za-z]{0,2})("""|'''|"|')/.exec(code.slice(at)),start=at,formatted=/f/i.test(mark);at+=mark.length+quote.length;push('string','',start);
  while(!code.startsWith(quote,at)){
   const char=code[at];if(char===undefined||char==='\n'&&quote.length===1)fail('has a text that does not end');
   if(char==='\\'&&!/r/i.test(mark))at+=2;
   else if(formatted&&(char==='{'||char==='}')&&code[at+1]===char)at+=2;
   else if(formatted&&char==='{'){push('op','(',at,{inText:true});depth++;at++;scan(()=>/^(?:![a-z][:}]|:|}|=\s*[:}!])/.test(code.slice(at))&&depth===line.findLast(item=>item.inText).depth+1);depth--;push('op',')',at);const rest=/^[^{}"'\n]*}/.exec(code.slice(at));if(!rest)fail('has an f-string that is not plain');at+=rest[0].length;}
   else at++;
  }
  at+=quote.length;
 };
 function scan(ends){
  for(;at<code.length;){
   if(ends?.())return;
   const rest=code.slice(at),char=rest[0];let found;
   if(char==='\n'){if(ends)fail('has an f-string that is not plain');at++;if(!depth){if(line.length)lines.push({indent,tokens:line});line=[];fresh=true;}continue;}
   if(fresh&&!depth){const spaces=/^ */.exec(rest)[0].length;at+=spaces;indent=spaces;fresh=false;continue;}
   if(char===' '){at++;continue;}
   if(char==='#'){at+=/^[^\n]*/.exec(rest)[0].length;continue;}
   if(/^(?:[rbfu]|br|rb|fr|rf)?["']/i.test(rest)){text();continue;}
   if((found=/^[A-Za-z_]\w*/.exec(rest))){push('name',found[0],at);at+=found[0].length;continue;}
   if((found=/^(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?j?/.exec(rest))){push('number',found[0],at);at+=found[0].length;continue;}
   if(!(found=/^(?:\*\*=|\/\/=|>>=|<<=|:=|->|[-+*/%&|^@=!<>]=|\*\*|\/\/|<<|>>|[-+*/%&|^~<>=()[\]{},:.@])/.exec(rest)))fail(`uses a sign that is not allowed here: ${char}`);
   if(')]}'.includes(found[0])&&--depth<0)fail('has brackets that do not match');
   push('op',found[0],at);if('([{'.includes(found[0]))depth++;at+=found[0].length;
  }
 }
 scan();if(depth)fail('has brackets that do not match');if(line.length)lines.push({indent,tokens:line});return lines;
}
/**
 * Reads one function or class and follows every name to where it comes from, as Python does. A name has to be an argument or a variable of the
 * function itself, or be in `allowed`, or belong to Python. So nothing of the run, such as `guesses` or `HEADER`, can be read or changed from inside.
 * Returns the places of all names in `allowed`, to write them under their own names.
 */
function outsideNames(code,allowed,fail){
 const lines=linesOf(code,fail),places=[],is=(token,text)=>token?.kind==='op'&&token.text===text,word=(token,text)=>token?.kind==='name'&&token.text===text,KNOWN=new Set([...BUILT_IN,'np','DataProblem']);
 const split=(tokens,mark,depth=tokens[0]?.depth??0)=>{const out=[[]];for(const token of tokens)if(is(token,mark)&&token.depth===depth)out.push([]);else out.at(-1).push(token);return out.filter(part=>part.length);};
 const closes=(tokens,from)=>{const end=tokens.findIndex((token,index)=>index>from&&token.kind==='op'&&')]}'.includes(token.text)&&token.depth===tokens[from].depth);return end<0?tokens.length:end;};
 /** The names that a target gives a value to. `a[0]` and `self.b` give none: they change something that exists. */
 function targets(tokens,self){
  return split(tokens,',').flatMap(part=>{
   if(is(part[0],'*'))part=part.slice(1);
   if(part.length===1&&part[0].kind==='name'&&!KEYWORDS.has(part[0].text))return [part[0].text];
   if((is(part[0],'(')||is(part[0],'['))&&closes(part,0)===part.length-1)return targets(part.slice(1,-1),self);
   if(part[0]?.kind==='name'&&is(part.at(-1),']'))return [];
   if(part.length===3&&is(part[1],'.')&&self&&word(part[0],self))return [];
   return fail('changes something that is not its own');
  });
 }
 /** The parts of one line that matter for names: what it binds, and in which stretch a name of a comprehension or a lambda holds. */
 function look(tokens,self){
  const bound=[],spans=[],[first]=tokens;
  tokens.forEach((token,index)=>{
   if(is(token,':='))bound.push(tokens[index-1].text);
   if(word(token,'lambda')){
    const colon=tokens.findIndex((item,place)=>place>index&&is(item,':')&&item.depth===token.depth),end=tokens.findIndex((item,place)=>place>colon&&(item.depth<token.depth||item.depth===token.depth&&(is(item,',')||word(item,'for'))));
    const own=parameters(tokens.slice(index+1,colon));if(tokens.slice(index,end<0?tokens.length:end).some(item=>is(item,':=')))fail('has a lambda that is not plain');spans.push({from:index,to:end<0?tokens.length:end,names:own.names,except:own.outside});
   }
   if(word(token,'for')&&token.depth>0){
    const open=tokens.findLastIndex((item,place)=>place<index&&item.kind==='op'&&'([{'.includes(item.text)&&item.depth===token.depth-1),end=closes(tokens,open),after=(from,...words)=>tokens.findIndex((item,place)=>place>from&&item.depth===token.depth&&words.some(text=>word(item,text)));
    // The list that a comprehension starts from is worked out before any of its names exist, also those of its later loops.
    const into=after(after(open,'for'),'in'),next=after(into,'for','if');
    spans.push({from:open,to:end,names:targets(tokens.slice(index+1,after(index,'in')),self),except:tokens.slice(into+1,next<0||next>end?end:next)});
   }
  });
  const body=word(first,'for')?[]:tokens,lambda=token=>spans.some(span=>word(tokens[span.from],'lambda')&&token.at>=tokens[span.from].at&&(span.to>=tokens.length||token.at<tokens[span.to].at));
  if(word(first,'for'))bound.push(...targets(tokens.slice(1,tokens.findIndex(token=>word(token,'in')&&token.depth===0)),self));
  if(word(first,'with')||word(first,'except'))tokens.forEach((token,index)=>{if(word(token,'as')){const end=tokens.findIndex((item,place)=>place>index&&item.depth===token.depth&&(is(item,',')||is(item,':')||is(item,')')));bound.push(...targets(tokens.slice(index+1,end),self));}});
  if(word(first,'del'))bound.push(...targets(tokens.slice(1),self));
  const change=body.findIndex(token=>token.kind==='op'&&token.depth===0&&/^(?:\*\*|\/\/|>>|<<|[-+*/%&|^@])=$/.test(token.text));
  if(change>0)bound.push(...targets(tokens.slice(0,change),self));
  const equal=body.flatMap((token,index)=>is(token,'=')&&token.depth===0&&!lambda(token)?[index]:[]);
  equal.forEach((place,index)=>bound.push(...targets(tokens.slice(index?equal[index-1]+1:0,place),self)));
  return {bound,spans};
 }
 /** The parameters of a function or a lambda. Their defaults and types are worked out outside of it. */
 function parameters(tokens){
  const names=[],outside=[];
  for(const part of split(tokens,',')){const own=part.filter((token,index)=>!(index===0&&(is(token,'*')||is(token,'**')||is(token,'/'))));if(!own.length)continue;if(own[0].kind!=='name')fail('has arguments that are not plain');names.push(own[0].text);outside.push(...own.slice(1));}
  return {names,outside};
 }
 /** Checks the names of some tokens in one place. `scopes` are the functions around it, the nearest last. */
 function check(tokens,scopes,spans=[]){
  const calls=[];
  tokens.forEach((token,index)=>{
   const before=tokens[index-1],after=tokens[index+1];
   if(token.kind==='op'&&'([{'.includes(token.text))calls.push(is(token,'(')&&!token.inText&&(before?.kind==='name'&&!KEYWORDS.has(before.text)||is(before,')')||is(before,']')));
   if(token.kind==='op'&&')]}'.includes(token.text))calls.pop();
   if(token.kind!=='name'||KEYWORDS.has(token.text)||is(before,'.'))return;
   if(is(after,'=')&&calls.at(-1)&&(is(before,'(')||is(before,',')))return;
   const {text}=token,inside=spans.some(span=>index>span.from&&index<span.to&&span.names.includes(text)&&!span.except.includes(token));
   if(inside||scopes.some(scope=>scope.has(text)))return;
   if(text==='np'&&!(is(after,'.')&&tokens[index+2]?.kind==='name'&&!NUMPY_OUTSIDE.has(tokens[index+2].text)))fail('uses numpy for something else than numbers');
   // Inside a function called `np`, `np` is still numpy. Any other name that is its own and also one of Python could mean both.
   if(text===own&&text==='np')return;
   if(text===own&&KNOWN.has(text))fail(`uses "${text}", which could be itself or a part of Python. Give the function another name`);
   if(allowed.has(text))places.push({at:token.at,name:text});else if(!KNOWN.has(text))fail(`uses "${text}", which it was not given`);
  });
 }
 /** One function with everything in it. `scopes` are the functions around it. */
 function readFunction(start,scopes,own){
  const {indent,tokens}=lines[start],open=tokens.findIndex(token=>is(token,'(')),close=closes(tokens,open);
  if(open!==2||!is(tokens.at(-1),':'))fail('must have its body on lines of its own');
  const {names,outside}=parameters(tokens.slice(3,close)),scope=new Set(names),self=own?names[0]:null;check([...outside,...tokens.slice(close+1)],scopes);
  let end=start+1;while(end<lines.length&&lines[end].indent>indent)end++;
  const found=[];
  for(let at=start+1;at<end;at++){
   const line=lines[at];
   if(word(line.tokens[0],'def')){scope.add(line.tokens[1].text);found.push({inner:at});const level=line.indent;while(at+1<end&&lines[at+1].indent>level)at++;continue;}
   const seen=look(statement(line),self);for(const name of seen.bound)scope.add(name);found.push({line,seen});
  }
  for(const {inner,line,seen} of found)if(inner)readFunction(inner,[...scopes,scope],false);else check(line.tokens,[...scopes,scope],seen.spans);
  return end;
 }
 /** Statements that this can follow, each on a line of its own. */
 function statement({tokens}){
  const [first]=tokens,opens=['if','elif','else','for','while','try','except','finally','with'];
  if(word(first,'class')||word(first,'match')&&is(tokens.at(-1),':')||word(first,'case')&&is(tokens.at(-1),':')||is(first,'@'))fail('has a part that is not plain');
  const colon=tokens.findIndex((token,index)=>is(token,':')&&token.depth===0&&!tokens.slice(0,index).some((item,place)=>word(item,'lambda')&&item.depth===0&&!tokens.slice(place,index).some(one=>is(one,':')&&one.depth===0)));
  if(opens.some(name=>word(first,name))?colon!==tokens.length-1:colon>=0)fail('must have each statement on a line of its own, without types for variables');
  return tokens;
 }
 const [head]=lines,own=head.tokens[1].text;
 for(const {tokens} of lines)tokens.forEach((token,index)=>{if(token.kind==='name'&&MADE.test(token.text)&&!is(tokens[index-1],'.'))fail(`uses the name "${token.text}". Names that start with "${PREFIX}" or "${LIBRARY}" belong to the exporter`);});
 places.push({at:head.tokens[1].at,name:head.tokens[1].text});
 if(word(head.tokens[0],'def'))readFunction(0,[],false);
 else{
  if(!is(head.tokens.at(-1),':'))fail('must have its body on lines of its own');check(head.tokens.slice(2),[]);
  // In a class, only methods and its description. A method does not see names of the class, so there are none to follow.
  const level=lines[1]?.indent;for(let at=1;at<lines.length;){if(word(lines[at].tokens[0],'def')&&lines[at].indent===level)at=readFunction(at,[],true);else if(lines[at].tokens.length===1&&(lines[at].tokens[0].kind==='string'||word(lines[at].tokens[0],'pass')))at++;else fail('can hold only methods');}
 }
 return places;
}
/**
 * The functions and classes of a slice that `names` need, each once and after the ones that it uses itself. A helper is {needs, code}: `needs` lists
 * what it uses, as `use(...)`, and `code` is one definition, written by hand as fixed text. It can use numpy as `np`, and `DataProblem` to stop with a
 * plain message. In the file every helper has a name that starts with "helper_", so it can never replace something else, or be replaced. This guards
 * against mistakes, not against the author of a slice.
 */
export function helperCode(helpers,names,imports,taken){
 const done=new Map(),open=new Set();
 const add=name=>{
  if(done.has(name))return;
  const helper=helpers.get(name),fail=why=>refuse('invalid',`The Python function "${name}" ${why}`);if(!helper)refuse('invalid',`A step uses a Python function that no slice brings: ${name}`);
  if(open.has(name))fail('needs itself');
  const {needs,code}=helper;
  if(typeof code!=='string'||code.length>4000||!new RegExp(`^(?:def|class) ${name}\\b[^\\n]*:\\n`).test(code)||code.trimEnd().split('\n').slice(1).some(line=>line&&!/^ {4}/.test(line)))fail('must be one definition');
  if(NEVER.test(code))fail('may only work with what it is given');
  const written=new Map([[name,PREFIX+name]]);
  open.add(name);for(const item of needs){if(!item.use)fail('can only name what it uses');if(item.name==='np'||item.name==='DataProblem')fail(`needs something called "${item.name}", which every function has already`);if(item.use!==HELPER&&item.name===name)fail('needs a part of a library that has its own name');if(written.has(item.name)&&item.name!==name)fail(`needs "${item.name}" twice`);if(item.use===HELPER)add(item.name);const text=expression(item,imports,taken);if(item.name!==name)written.set(item.name,text);}open.delete(name);
  let text=code.trimEnd();for(const place of outsideNames(text,written,fail).sort((a,b)=>b.at-a.at))text=text.slice(0,place.at)+written.get(place.name)+text.slice(place.at+place.name.length);
  done.set(name,text);
 };
 for(const name of names)add(name);return [...done.values()];
}
/**
 * The Python of one chart: the lines of a function that gets `run` and returns `chart(...)`. A slice writes it by hand as fixed text, and it only
 * works out numbers. This is a guard against mistakes, not against its author, so it simply refuses words that have no place there.
 */
export function chartBody(source){
 if(typeof source!=='string'||source.length>8000||!/^\S/.test(source)||!/\breturn chart\(/.test(source))refuse('invalid','The Python of a chart must return a chart');
 if(/\b(?:import|exec|eval|open|compile|globals|locals|getattr|setattr|input|global|nonlocal|Path|DATA_PATH|ROWS|CELLS|TARGET|TABLE|USED|SPLIT|ANALYSIS|TRIALS|GUESSES|RESULT|SNAPSHOT|RECORDED|NEEDS|CHARTS|FIGURES|MEASURES|FINAL_MODEL|FOLDER|VALUES|HIDDEN|LEFT_OUT|DIFFERENCES|COMPLETED|STEPS|MADE|SOURCE|RUN_SETTINGS|begin_step|end_step|end_run|forget_from|get_ipython|remove_saved|COMPARED|MISSING_CHARTS|json|sys|os)\b|__|[^\n\x20-\x7e]/.test(source))refuse('invalid','The Python of a chart may only work out numbers from its run');
 return source.trimEnd().split('\n').map(line=>line?'    '+line:line).join('\n');
}
