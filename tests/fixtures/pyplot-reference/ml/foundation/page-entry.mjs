// Adds the result view to the real page, with the charts of the test model. Only the browser check loads it.
import {addResultView} from '../../../../../pyplot/core/result-workspace-view.mjs';
import {createFeatures} from '../../../../../pyplot/core/ml/integration/features.mjs';
import {createMLResultView} from '../../../../../pyplot/core/ml/integration/result-view.mjs';
import {PROBE} from './probe-feature.mjs';
addResultView(createMLResultView({features:createFeatures([PROBE]),onReady(controls){window.mlCheck=controls;}}));
