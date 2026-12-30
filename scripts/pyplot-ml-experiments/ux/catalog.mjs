// Prototype catalog. Names and settings follow scikit-learn 1.8; nothing here runs a model.
const number=(key,label,value,min,max,extra={})=>({key,label,type:'number',value,min,max,step:1,integer:extra.step!=='any',...extra});
const choice=(key,label,value,options)=>({key,label,type:'choice',value,options});
const flag=(key,label,value)=>({key,label,type:'flag',value});

/** Lanes run in this order. Numeric and category steps run side by side, then their columns are combined. */
export const LANES={
 numeric:{title:'Numeric columns',noun:'numeric step'},
 category:{title:'Category columns',noun:'category step'},
 features:{title:'All columns together',noun:'feature step'},
 model:{title:'Model',noun:'model'}
};
export const STEPS={
 'impute-number':{lane:'numeric',name:'Fill missing values',help:'Replaces each blank with one value learned from the training rows.',fills:true,
  fields:[choice('strategy','Fill with','median',[['median','Median'],['mean','Mean'],['constant','A fixed number']]),number('constant','Fixed number',0,-1e6,1e6,{step:'any',when:{strategy:'constant'}})]},
 'impute-neighbours':{lane:'numeric',name:'Fill from similar rows',help:'Fills each blank using the most similar complete rows.',fills:true,
  fields:[number('neighbours','Similar rows',5,1,50,{tune:[3,15]})]},
 'scale-standard':{lane:'numeric',name:'Standardize',help:'Centres each column on 0 with a standard deviation of 1.',scales:true,fields:[]},
 'scale-robust':{lane:'numeric',name:'Standardize, ignoring outliers',help:'Uses the median and middle half of the data, so outliers have less pull.',scales:true,fields:[]},
 'power':{lane:'numeric',name:'Reduce skew',help:'Applies a Yeo-Johnson transform to make a skewed column more symmetric.',scales:true,needsComplete:false,fields:[flag('standardize','Standardize the result',true)]},
 'polynomial':{lane:'numeric',name:'Add curves and interactions',help:'Adds squared terms and products of columns. The number of columns grows quickly.',needsComplete:true,
  fields:[number('degree','Highest power',2,2,3,{tune:[2,3]}),flag('interactionOnly','Products only',false)]},
 'impute-category':{lane:'category',name:'Fill missing categories',help:'Fills blanks with the most common category or with a label.',fills:true,
  fields:[choice('strategy','Fill with','constant',[['constant','The label “Missing”'],['most_frequent','The most common category']])]},
 'one-hot':{lane:'category',name:'One column per category',help:'Makes a yes/no column for each category. Categories not seen in training become all “no”.',encodes:true,
  fields:[number('minFrequency','Combine categories with fewer rows than',1,1,500)]},
 'ordinal':{lane:'category',name:'Number the categories',help:'Gives each category a number. Use it for tree models, or where the categories have a real order.',encodes:true,ordinal:true,fields:[]},
 'variance':{lane:'features',name:'Drop constant columns',help:'Removes columns that hardly change.',fields:[number('threshold','Drop at or below variance',0,0,10,{step:'any'})]},
 'select-best':{lane:'features',name:'Keep the strongest columns',help:'Scores each column against the target, using training rows only.',needsComplete:true,width:'k',
  fields:[number('k','Columns to keep',8,1,500,{tune:[4,12]})]},
 'pca':{lane:'features',name:'Combine into components (PCA)',help:'Replaces the columns with fewer uncorrelated ones. The model becomes harder to explain.',needsComplete:true,needsScale:true,width:'components',
  fields:[number('components','Components',5,1,500,{tune:[2,10]})]},
 'dummy':{lane:'model',tasks:['regression','classification'],name:'Baseline',help:'Always predicts the average or the most common class. Any useful model must beat it.',fields:[]},
 'ridge':{lane:'model',tasks:['regression'],name:'Ridge regression',help:'A linear model that keeps coefficients small.',needsComplete:true,needsScale:true,linear:true,
  fields:[number('alpha','Penalty (alpha)',1,.0001,10000,{step:'any',tune:[.01,100],log:true})]},
 'forest':{lane:'model',tasks:['regression','classification'],name:'Random forest',help:'Averages many decision trees.',
  fields:[number('trees','Trees',100,10,500,{tune:[50,300]}),number('leaf','Smallest leaf',1,1,200,{tune:[1,20]})]},
 'boosting':{lane:'model',tasks:['regression','classification'],name:'Gradient boosting',help:'Builds trees one after another, each correcting the last. Fast on larger worksheets.',
  fields:[number('rate','Learning rate',.1,.001,1,{step:'any',tune:[.02,.3],log:true}),number('iterations','Rounds',100,10,1000,{tune:[50,300]}),number('leaf','Smallest leaf',20,1,500,{tune:[5,50]})]},
 'svm':{lane:'model',tasks:['regression','classification'],name:'Support vector machine',help:'Fits smooth curves. Slow on large worksheets.',noProbability:true,needsComplete:true,needsScale:true,
  fields:[number('c','Penalty (C)',1,.001,1000,{step:'any',tune:[.1,100],log:true})]},
 'logistic':{lane:'model',tasks:['classification'],name:'Logistic regression',help:'A linear model for classes.',needsComplete:true,needsScale:true,linear:true,
  fields:[number('c','Penalty (C)',1,.001,1000,{step:'any',tune:[.01,100],log:true})]},
 'neural':{lane:'model',tasks:['regression','classification'],name:'Neural network',help:'One hidden layer. Needs standardized columns and plenty of rows.',needsComplete:true,needsScale:true,
  fields:[number('units','Hidden units',100,2,300,{tune:[20,200]}),number('alpha','Penalty (alpha)',.0001,.000001,10,{step:'any',tune:[.0001,.1],log:true})]}
};
export const ROLES=[['predictor','Predictor'],['target','Target'],['group','Group'],['time','Time order'],['weight','Row weight'],['identifier','Row label'],['exclude','Leave out']];
/** Roles that make sense for each kind of column. A date can order rows, but it cannot be predicted or used as a weight. */
export const ROLES_BY_TYPE={number:['predictor','target','group','time','weight','identifier','exclude'],text:['predictor','target','group','identifier','exclude'],date:['time','group','identifier','exclude']};
export const SINGLE_ROLES=['target','group','time','weight'];
export const TASKS=[['regression','An amount'],['classification','A class']];
/** `groups` and `time` say which column each split needs. `gap` applies only where time order matters. */
export const SPLITS={
 'grouped':{name:'Keep groups together',help:'Use this when one heat, coil or patient has several rows.',groups:true},
 'grouped-ordered':{name:'Keep groups together, in time order',help:'Use this for production records: several rows per heat, and later heats to predict.',groups:true,time:true},
 'ordered':{name:'Train on the past, check on the future',help:'Use this when you will predict later rows from earlier ones.',time:true},
 'stratified':{name:'Shuffle, keeping class shares equal',help:'Use this for independent rows when some classes are rare.',task:'classification'},
 'random':{name:'Shuffle the rows',help:'Use this only when every row is independent.'}
};
/** `probability` measures need a model that gives a chance for each class. */
export const SCORES={
 regression:[['rmse','Typical error (RMSE), lower is better'],['mae','Average error (MAE), lower is better'],['r2','Variation explained (R²), higher is better']],
 classification:[['balanced-accuracy','Balanced accuracy, higher is better'],['f1-macro','F1 averaged over classes, higher is better'],['log-loss','Log loss, lower is better']]
};
export const SPLIT_LIMITS={folds:{label:'Folds',min:2,max:10,integer:true},testPercent:{label:'Held back (%)',min:10,max:50,integer:true},seed:{label:'Seed',min:0,max:4294967295,integer:true},gap:{label:'Days left out before each check',min:0,max:30,integer:true}};
export const CANDIDATE_LIMITS={label:'Combinations to try',min:2,max:100,integer:true};
/** Invented sample worksheet. The counts describe the sample, not real production data. */
export const SAMPLE={name:'Plate samples (made-up data)',rows:1200,columns:[
 {id:'sample',name:'Sample no.',type:'text',levels:1200,missing:0,role:'identifier'},
 {id:'heat',name:'Heat no.',type:'text',levels:240,missing:0,role:'group'},
 {id:'cast',name:'Cast date',type:'date',levels:90,missing:0,role:'exclude'},
 {id:'carbon',name:'Carbon',type:'number',missing:0,role:'predictor'},
 {id:'manganese',name:'Manganese',type:'number',missing:0,role:'predictor'},
 {id:'niobium',name:'Niobium',type:'number',missing:14,role:'predictor'},
 {id:'finish',name:'Finish temperature',type:'number',missing:36,role:'predictor'},
 {id:'cooling',name:'Cooling rate',type:'number',missing:52,role:'predictor'},
 {id:'thickness',name:'Thickness',type:'number',missing:0,role:'predictor'},
 {id:'passes',name:'Rolling passes',type:'number',levels:4,missing:0,role:'exclude'},
 {id:'line',name:'Line',type:'text',levels:3,missing:0,role:'predictor'},
 {id:'grade',name:'Grade family',type:'text',levels:5,missing:21,role:'predictor'},
 {id:'yield',name:'Yield strength',type:'number',missing:0,role:'target'},
 {id:'result',name:'Test result',type:'text',levels:2,missing:0,role:'exclude'}
]};
