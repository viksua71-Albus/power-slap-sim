const S=require('../sim.js');
const P={
 bruno:{name:'Bruno',sex:'M',age:31,height:190,weight:128,bodyFat:24,neck:47,reach:82,handLen:21,hand:9,exp:5,chin:8,dom:'D'},
 tiago:{name:'Tiago',sex:'M',age:27,height:182,weight:98,bodyFat:14,neck:42,reach:78,handLen:20,hand:8,exp:4,chin:7,dom:'D'},
 dani:{name:'Dani',sex:'M',age:23,height:175,weight:75,bodyFat:11,neck:37,reach:73,handLen:19,hand:6,exp:2,chin:5,dom:'I'},
 lucia:{name:'Lucia',sex:'F',age:29,height:172,weight:68,bodyFat:20,neck:33,reach:70,handLen:18,hand:7,exp:4,chin:7,dom:'D'},
 valeria:{name:'Valeria',sex:'F',age:33,height:178,weight:84,bodyFat:22,neck:36,reach:74,handLen:19,hand:8,exp:4,chin:8,dom:'D'},
 irene:{name:'Irene',sex:'F',age:24,height:165,weight:58,bodyFat:18,neck:31,reach:67,handLen:17,hand:5,exp:2,chin:5,dom:'I'},
};
const pairs=[['tiago','tiago'],['dani','dani'],['bruno','tiago'],['bruno','irene'],['lucia','lucia'],['valeria','lucia'],['irene','irene'],['tiago','lucia'],['lucia','dani']];
for(const [a,b] of pairs){
  const N=2000; const m={};const K=(r)=>r.result.method==='TKO'?r.result.detail:r.result.method;let g=0,F=0,cr=0,rounds=0,cnt=0;
  for(let i=0;i<N;i++){const r=S.simulateFight(P[a],P[b],{seed:i+1});m[K(r)]=(m[K(r)]||0)+1;
   r.events.filter(e=>e.type==='slap').forEach(e=>{F+=e.report.force;g+=e.report.aLin;cr+=e.report.concRisk;cnt++});}
  const nom=S.nominalSlap(P[a],P[b]);
  console.log(a,'vs',b,'F',Math.round(F/cnt),'g',(g/cnt).toFixed(0),'risk',(cr/cnt).toFixed(0),'nomA->B',Math.round(nom.force),nom.concRisk.toFixed(0), JSON.stringify(Object.fromEntries(Object.entries(m).map(([k,v])=>[k,Math.round(v/N*100)]))));
}
