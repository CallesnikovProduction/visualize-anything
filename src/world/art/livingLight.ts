/** Smooth, bounded lamp modulation. No random flashes or shadow-map churn. */
export function livingLight(elapsed:number,phase:number, warmth:number, dusk:number) {
  const t=Number.isFinite(elapsed)?elapsed:0;
  const warm=Math.min(1,Math.max(0,warmth));
  const mode=Math.min(1,Math.max(0,dusk));
  const low=.64*Math.sin(t*2.87+phase)+.25*Math.sin(t*5.18+phase*.71)+.11*Math.sin(t*7.23+phase*.39);
  const arc=.74*Math.sin(t*1.21+phase)+.26*Math.sin(t*2.06+phase*.47);
  // Fire has quicker irregular lobes; arcane sources breathe slower.
  return 1+mode*.04*warm*low+(.052*warm)*low+(1-warm)*(.041+.017*mode)*arc;
}

