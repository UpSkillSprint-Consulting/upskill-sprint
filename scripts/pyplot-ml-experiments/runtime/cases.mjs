const REGRESSION=['ridge','hist-gradient-boosting','gradient-boosting','random-forest-100','svr-rbf','mlp-100'];
const CLASSIFICATION=['logistic','hist-gradient-boosting-class','random-forest-100-class'];
const fit=(id,args)=>({id,name:'fit_case',args});
/** Every case also runs in ordinary Python, and the two answers must agree. */
export const FIT_CASES=[
 ...REGRESSION.flatMap(model=>[480,2000,10000].map(rows=>fit(`${model}/${rows}`,{model,rows,repeats:20,budget:8}))),
 ...CLASSIFICATION.flatMap(model=>[[2000,2],[2000,5],[10000,2]].map(([rows,classes])=>fit(`${model}/${rows}/${classes}-class`,{model,rows,classes,repeats:20,budget:8}))),
 fit('ridge/2000/wide-dense',{model:'ridge',rows:2000,numeric:20,categorical:8,levels:50,dense:true,repeats:20,budget:8}),
 fit('ridge/2000/wide-sparse',{model:'ridge',rows:2000,numeric:20,categorical:8,levels:50,dense:false,repeats:20,budget:8}),
 fit('random-forest-100/2000/wide-dense',{model:'random-forest-100',rows:2000,numeric:20,categorical:8,levels:50,repeats:5,budget:8})
];
export const EXPLAIN_CASES=[
 {id:'explain/ridge/200',name:'explain',args:{kind:'ridge',rows:200}},
 {id:'explain/hist-gradient-boosting/200',name:'explain',args:{kind:'hist-gradient-boosting',rows:200}},
 {id:'explain/random-forest-100/200',name:'explain',args:{kind:'random-forest-100',rows:200}},
 {id:'explain/svr-rbf/5',name:'explain',args:{kind:'svr-rbf',rows:5}}
];
export const CALIBRATION=REGRESSION.map(model=>({id:'calibrate/'+model,name:'calibrate',args:{model,rows:10000}}));
