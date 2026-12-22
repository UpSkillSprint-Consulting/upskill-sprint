// Benard median rank. start is zero-based and end is exclusive.
export function distributionRankPosition(start,end,n){
  return ((start+1+end)/2-.3)/(n+.4);
}
