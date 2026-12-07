import {attachWorker} from '../../pyplot/core/worker-entry.mjs';

const shapes = [[10000,10], [50000,20], [100000,20], [500000,10], [2500,2000]];
const tokens = [null, '<0.1', '1,234', 'bad', 'NA', 'ND', 'A', '00012'];

function observation(row, column, width) {
  // Keep synthetic string usage below the registry ceiling on wide shapes.
  if (width < 100 && column === 1) return tokens[row % tokens.length];
  if (column === 2 && row % 19 === 0) return 'measurement-' + row;
  if (column === 3) return null;
  if (row % 23 === 0 && column % 7 === 0) return tokens[((row + column) / 2 | 0) % tokens.length];
  return (row * 3 + column) / 4;
}

attachWorker({
  listen: handle => self.addEventListener('message', ({data}) => {
    if (data.operation !== 'seed') { handle(data); return; }
    const shape = shapes[data.args?.shape];
    if (!shape) {
      self.postMessage({protocol:1,id:data.id,ok:false,error:{code:'INVALID_SHAPE'}});
      return;
    }
    const [height,width] = shape;
    const rows = Array.from({length:height}, (_,row) =>
      Array.from({length:width}, (_,column) => observation(row,column,width)));
    const columns = Array.from({length:width}, (_,index) => ({name:'Measurement ' + (index + 1),type:'number'}));
    handle({...data,operation:'register',cancellable:false,args:{
      input:{name:'Validation benchmark',source:{kind:'sample'},rows,columns}
    }});
  }),
  send: (message,transfer) => self.postMessage(message,transfer)
});
