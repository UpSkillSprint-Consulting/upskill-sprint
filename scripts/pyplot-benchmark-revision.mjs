// Identify exactly which tree a benchmark measured. Pull-request workflows check
// out GitHub's synthetic merge commit, so GITHUB_SHA alone is not the PR head.
import {execFileSync} from 'node:child_process';

export function benchmarkRevision({env=process.env,cwd=process.cwd(),git=args=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}={}){
 const sha=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value)?value:null;
 let measured=null;
 try{measured=sha(git(['rev-parse','HEAD']));}catch{measured=null;}
 measured??=sha(env.GITHUB_SHA);
 let dirty=null;
 try{dirty=git(['status','--porcelain','--untracked-files=no'])!=='';}catch{dirty=null;}
 return {commit:measured,pullRequestHead:sha(env.PYPLOT_PR_HEAD_SHA),pullRequestBase:sha(env.PYPLOT_PR_BASE_SHA),dirty};
}
