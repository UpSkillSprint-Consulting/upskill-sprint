import {addResultView} from '../../result-workspace-view.mjs';
import {FEATURES} from './feature-list.mjs';
import {createMLResultView} from './result-view.mjs';
addResultView(createMLResultView({features:FEATURES}));
