// The ML experiments of the open project, on the page. It adds them to the project that is saved, takes them out again when a project opens,
// and runs the final test in the one safe order: write down that the rows are about to be used, save, score, write down the score, save.
import {MAX_RESULTS,ML_RESULTS_WORKSPACE_VERSION} from '../../result-workspace-contract.mjs';
import {refuse,text} from '../contracts/base.mjs';
import {closeFinalTest,emptyLedger,finalTestStatus,openEntry,openFinalTest} from '../contracts/ledger.mjs';
import {finishResult} from '../contracts/result.mjs';
import {readMLChartView} from './chart-view.mjs';
import {readSavedExperiment} from './saved-experiment.mjs';
import {ML_EXPERIMENT,ML_RESULTS} from './result-addition.mjs';

/**
 * `save()` must store the whole project and resolve only when that is certain. It should repeat the same save if the answer was lost.
 * `session` is the PyPlot session that trained the models.
 * `history({ledger, ledgerIncomplete})` asks the worksheet worker (action finalTestRecord) what this visit knows about the open worksheets. An
 * ordinary project carries no record, so without the answer its status is "unknown". The worker checks every save by itself as well.
 */
export function createExperimentStore({session,save,history=null,now=()=>new Date().toISOString()}){
 let documents=new Map(),removed=new Map(),ledger=emptyLedger(),incomplete=false,generation=0,testing=false,consulted=history===null;
 /** The hash of an entry that was opened here and has certainly not been scored yet, because its save failed. */
 let unscored=null;
 const find=id=>documents.get(id)??refuse('state','This ML result is no longer in the project');
 // The record must stay in time order, also when the clock of this computer is behind the one that wrote the last entry.
 const moment=()=>{const last=ledger.entries.at(-1)?.at,time=now();return last&&last>time?last:time;};
 const experimentOf=({experiment:{config,result}},testRows)=>({source:config.source,config:result.config,split:result.split,testRows});
 /** Joins what the worker knows. An answer that does not hold everything this page knows is refused, and one for another project is dropped. */
 async function ask(mark){
  const answer=await history({ledger,ledgerIncomplete:incomplete});
  if(mark!==generation)return;
  const known=ML_RESULTS.recordFrom({ledger:answer.ledger,ledgerIncomplete:answer.incomplete});
  if(!ML_RESULTS.covers(known,{ledger,incomplete}))refuse('state','The worksheet worker does not know the record of final tests of this project');
  ({ledger,incomplete}=known);consulted=true;
 }
 /** The worker takes one request at a time, so a question that is still open is shared, and one of an earlier project is waited for. */
 let asking=null;
 function consult(){
  if(!history)return Promise.resolve();
  if(asking?.mark===generation)return asking.work;
  const mark=generation,earlier=asking?.work,mine={mark};
  mine.work=(async()=>{try{await earlier;}catch{/* It has told its own caller. */}if(mark===generation)await ask(mark);})().finally(()=>{if(asking===mine)asking=null;});
  asking=mine;return mine.work;
 }
 const abandon=()=>{ledger=closeFinalTest(ledger,{at:moment(),result:null});unscored=null;};
 const kept=async()=>{try{await save();return null;}catch(error){return error;}};
 return Object.freeze({
  get documents(){return structuredClone([...documents.values()]);},get ledger(){return ledger;},
  /** Whether a part of the record is known to be lost. It stays with the project, and no final test is run in it any more. */
  get incomplete(){return incomplete;},
  /** Adds one finished or stopped run. `others` counts the other results in the project, which share the same slots. */
  add({id,title,graph,experiment},others=0){
   if(!documents.has(id)&&documents.size+others>=MAX_RESULTS)refuse('limit',`This project already has ${MAX_RESULTS} saved results. Remove one first`);
   if(testing)refuse('state','Wait for the final test to finish');
   if(documents.get(id)?.experiment.result.state==='evaluated')refuse('state','A result with a final test is frozen. Save the new run as another result');
   const saved=readSavedExperiment(experiment);
   if(saved.result.state==='evaluated')refuse('state','A final test must be run here, so that it is written down');
   if(!documents.size&&history)consulted=false;
   documents.set(id,structuredClone({id,title,kind:ML_EXPERIMENT,request:{source:saved.config.source},policy:'frozen',graph,experiment:saved}));
  },
  /** Asks the worker what is known about the worksheets of this project. Call it after the first ML result was added; a final test asks again. */
  consult(){if(testing)refuse('state','Wait for the final test to finish');return consult();},
  /** Deletes a result. The record of its final test stays. The result itself can be put back until another project is opened. */
  remove(id){if(testing)refuse('state','Wait for the final test to finish');if(!documents.has(id))return false;removed.set(id,documents.get(id));if(removed.size>MAX_RESULTS)removed.delete(removed.keys().next().value);return documents.delete(id);},
  /** Puts back exactly what `remove` took out. */
  putBack(id){
   if(testing)refuse('state','Wait for the final test to finish');
   const document=removed.get(id)??refuse('state','This ML result can no longer be put back');
   removed.delete(id);documents.set(id,document);
  },
  /** Changes how a result is shown: its title, or the charts and their look. The recipe, the scores and the record of final tests stay as they are. */
  present(id,{title,chartView}){
   const document={...find(id)};
   if(title!==undefined)document.title=text(120)(title,'title');
   if(chartView===null)delete document.chartView;else if(chartView!==undefined)document.chartView=readMLChartView(chartView);
   documents.set(id,document);
  },
  /**
   * Drops results whose worksheet was deleted, as the project does with every other result: a project that points to a missing worksheet
   * cannot be saved. `datasetIds` are the worksheets that are left. The record of final tests stays. Returns the titles that were dropped.
   */
  worksheets(datasetIds){
   if(testing)refuse('state','Wait for the final test to finish');
   const left=new Set(datasetIds),dropped=[...documents.values()].filter(document=>!left.has(document.request.source.datasetId));
   for(const {id} of dropped)documents.delete(id);
   for(const [id,document] of removed)if(!left.has(document.request.source.datasetId))removed.delete(id);
   return dropped.map(document=>document.title);
  },
  /** Adds the experiments to what the project view captured. A project without any stays exactly as it was. */
  addTo(results){
   if(!documents.size&&!ledger.entries.length&&!incomplete)return results;
   // Each result keeps its place in the project.
   const left=new Map(documents),held=results.documents.flatMap(document=>{if(document.kind!==ML_EXPERIMENT)return [document];const own=left.get(document.id);left.delete(document.id);return own?[structuredClone(own)]:[];});
   if(held.length+left.size>MAX_RESULTS)refuse('limit',`A project holds up to ${MAX_RESULTS} saved results. Remove one first`);
   return {...results,schemaVersion:ML_RESULTS_WORKSPACE_VERSION,documents:[...held,...structuredClone([...left.values()])],ledger,...(incomplete?{ledgerIncomplete:true}:{})};
  },
  /**
   * Takes over an opened project, whose results the worker has checked. A final test that was still open is closed as abandoned: nobody can
   * know whether its rows were scored, so they count as used. Nothing is trained, scored or worked out again.
   */
  open(results){
   generation++;testing=false;unscored=null;removed=new Map();
   documents=new Map((results?.ledger?results.documents:[]).filter(document=>document.kind===ML_EXPERIMENT).map(document=>[document.id,structuredClone(document)]));
   ({ledger,incomplete}=ML_RESULTS.recordOf({results}));
   // The worker has already joined what it knows to the record of an ML project. An ordinary project has none yet.
   consulted=history===null||results?.ledger!==undefined;
   const interrupted=openEntry(ledger)!==null;if(interrupted)abandon();
   return {experiments:documents.size,interrupted,...(incomplete?{incomplete}:{})};
  },
  /**
   * What a person must be told before a final test: unused, same-rows, maybe-seen or used. "unknown" means that a part of the record is lost,
   * so nobody can say whether the rows were used. Only "used" is still certain then.
   */
  status(id,context){const {status}=finalTestStatus(ledger,experimentOf(find(id),context.testRows));return (incomplete||!consulted)&&status!=='used'?'unknown':status;},
  /**
   * Runs the final test once. `confirmed` is the status that the person saw and agreed to.
   * Returns {status:'evaluated'|'not-saved'|'abandoned', saved, code, message}. "not-saved" means that nothing was scored and the test can be tried again.
   */
  async finalTest(id,{context,confirmed,runId,limits}){
   if(testing)refuse('state','Another final test is running');
   const mark=generation;
   if(history){
    find(id);testing=true;
    try{await consult();}finally{if(mark===generation)testing=false;}
    if(mark!==generation)return {status:'abandoned',saved:false,code:'PROJECT_CHANGED',message:'Another project was opened'};
   }
   const document=find(id),{result}=document.experiment,mine=experimentOf(document,context.testRows),open=openEntry(ledger);
   if(result.state!=='selected')refuse('state','Only a chosen model can take the final test');
   if(['config','split'].some(key=>result[key]!==context.hashes[key]))refuse('mismatch','This is the data of another result');
   if(incomplete&&finalTestStatus(ledger,mine).status!=='used')refuse('state','A part of the record of final tests in this project is lost, so these held-back rows may have been used already. The results stay readable, but a final test needs new data in a new project');
   // Look before opening: once opened, the rows count as used even if the model turns out to be gone.
   if(!session.holdsML(result.modelId))refuse('state','This trained model is no longer in memory. Train it again before the final test');
   const again=open!==null&&open.hash===unscored&&open.config===mine.config&&open.split===mine.split&&open.modelId===result.modelId;
   if(!again)ledger=openFinalTest(ledger,{...mine,at:moment(),modelId:result.modelId,confirmed});
   testing=true;unscored=openEntry(ledger).hash;
   try{
    const failed=await kept();
    if(mark!==generation)return {status:'abandoned',saved:false,code:'PROJECT_CHANGED',message:'Another project was opened'};
    if(failed)return {status:'not-saved',saved:false,code:failed.code??null,message:'The project could not be saved, so the final test was not started. Nothing was scored'};
    unscored=null;
    let outcome;
    try{outcome=await session.finalTestML({runId,result,context,ledger,limits}).done;}
    catch(error){outcome={status:'refused',code:error.code??null,message:error.message};}
    if(mark!==generation)return {status:'abandoned',saved:false,code:'PROJECT_CHANGED',message:'Another project was opened'};
    if(outcome.status==='tested'){
     try{
      const finished=finishResult(result,{ledger,event:outcome.event,context,finishedAt:moment()});
      // Both together: a score without its entry, or an entry without its score, can never be saved.
      // The title and the charts may have been changed while the test ran.
      ({ledger}=finished);documents.set(id,{...find(id),experiment:readSavedExperiment({...document.experiment,result:finished.result})});
      const lost=await kept();
      return {status:'evaluated',saved:!lost,code:lost?.code??null,message:lost?'The score is not saved yet. Save the project to keep it':null};
     }catch(error){if(openEntry(ledger)===null)throw error;outcome={code:error.code??null,message:error.message};}
    }
    abandon();
    const lost=await kept();
    return {status:'abandoned',saved:!lost,code:outcome.code??null,message:outcome.message??'The final test did not finish. Its rows count as used'};
   }finally{if(mark===generation)testing=false;}
  },
  /** Gives up a test whose save failed. Its rows count as used from then on. */
  giveUp(){if(testing)refuse('state','Wait for the final test to finish');if(openEntry(ledger))abandon();}
 });
}
