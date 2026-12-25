export const WORKSHEET_TAB_COLORS=Object.freeze([
 {id:'amber',label:'Amber',fill:'#f57d00'},
 {id:'blue',label:'Blue',fill:'#0077b5'},
 {id:'blue-grey',label:'Blue grey',fill:'#21759b'},
 {id:'cyan',label:'Cyan',fill:'#1ab7ea'},
 {id:'dark-red',label:'Dark red',fill:'#b92b27'},
 {id:'deep-orange',label:'Deep orange',fill:'#ff3300'},
 {id:'deep-purple',label:'Deep purple',fill:'#410093'},
 {id:'green',label:'Green',fill:'#3aaf85'},
 {id:'grey',label:'Grey',fill:'#34465d'},
 {id:'light-blue',label:'Light blue',fill:'#55acee'},
 {id:'light-green',label:'Light green',fill:'#25d366'},
 {id:'orange',label:'Orange',fill:'#ff6600'},
 {id:'purple',label:'Purple',fill:'#ea4c89'},
 {id:'red',label:'Red',fill:'#cd201f'},
 {id:'teal',label:'Teal',fill:'#00b489'},
 {id:'yellow',label:'Yellow',fill:'#fffc00'},
 // No longer offered, but saved projects can still use them.
 {id:'pink',label:'Pink',fill:'#a21caf',retired:true},
 {id:'slate',label:'Slate',fill:'#475569',retired:true},
]);

// Black or white, whichever is easier to read on the color.
export function tabTextColor(fill){
 const [r,g,b]=[1,3,5].map(at=>{const v=parseInt(fill.slice(at,at+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
 return .2126*r+.7152*g+.0722*b>.179?'#000':'#fff';
}
