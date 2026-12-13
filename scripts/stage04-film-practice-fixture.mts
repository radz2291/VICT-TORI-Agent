export const filmPracticeBrief={
  prompt:'Build a Film Practice Log. Let me record what I practiced, what worked and why, and my next experiment. Let me log from chat or a form and see my practice days.',
  args:{
    title:'Film Practice Log',slug:'film-practice-log',
    description:'Record filmmaking practice, discoveries and the next experiment by practice date.',
    fields:[
      {name:'day',label:'Practice date',codec:'date',required:true,role:'group-date'},
      {name:'practice',label:'What I practiced',codec:'text',required:true},
      {name:'lesson',label:'What worked',codec:'text',required:true},
      {name:'reason',label:'Why it worked',codec:'text',required:true},
      {name:'next',label:'Next experiment',codec:'text',required:true,role:'next-step'},
      {name:'source',label:'Source link',codec:'https',required:false},
    ],
  },
  reply:'Open the Film Practice Log candidate to inspect it and try the form.',
};

export function qualifyFilmPracticeReview(e:{
  extensionId:string;requestedGrants:readonly string[];detachedEvidenceDigest:string;
}){
  return /^tori\.film-practice-log-[a-f0-9]{32}$/.test(e.extensionId)&&e.requestedGrants.length===1&&
    e.requestedGrants[0]===e.extensionId+'.save'&&/^sha256:[a-f0-9]{64}$/.test(e.detachedEvidenceDigest);
}
