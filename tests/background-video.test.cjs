// Run with node tests/background-video.test.cjs (no browser or network required).
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
// The homepage and the GetSpeed pages share this one implementation.
(async()=>{for (const file of ['getspeed-motion.js']) {
 const source=fs.readFileSync(file,'utf8');
 const code=source.slice(source.indexOf('(() => {'),source.indexOf('})();')+5);
 for (const mobile of [false,true]) for(const reduce of [false,true]) for(const seed of [0.1,0.4,0.7,0.95]) {
  const events={}, docEvents={}, preference={matches:reduce,addEventListener(_,fn){this.change=fn;}}, timers=[];
  let observer,loads=0,plays=0,pauses=0,refuse=0,after=null;
  const video={duration:30,currentTime:0,muted:false,paused:true,readyState:0,ended:false,classList:{add(){},remove(){}},
   getAttribute(){return this.src;},closest(){return {};},load(){loads++;this.readyState=0;},after(b){after=b;},
   play(){plays++;if(refuse>0){refuse--;return Promise.reject(Object.assign(new Error('x'),{name:'NotAllowedError'}));}this.paused=false;return Promise.resolve();},
   pause(){pauses++;this.paused=true;},addEventListener(k,v){events[k]=v;}};
  const button={remove(){after=null;},setAttribute(){},addEventListener(){}};
  const window={addEventListener(){}};const document={hidden:false,documentElement:{lang:'de'},querySelector(){return video;},addEventListener(k,v){docEvents[k]=v;},removeEventListener(k){delete docEvents[k];},createElement(){return button;}};
  const flush=()=>new Promise(r=>setImmediate(r));
  vm.runInNewContext(code,{document,Math:Object.assign(Object.create(Math),{random:()=>seed}),matchMedia:q=>q.includes('reduced-motion')?preference:{matches:mobile},window,IntersectionObserver:class{constructor(fn){observer=fn;}observe(){}},setTimeout:(f,ms)=>timers.push(f),clearTimeout(){}});
  assert.equal(loads,0,'No download before intersection');
  observer([{isIntersecting:true}]);
  if(reduce){assert.equal(loads,0,'Reduced motion uses existing static image');continue;}
  assert.equal(loads,1);assert.equal(video.src.includes('/mobile/'),mobile);assert(video.src.includes('/optimized/'));
  assert.equal(video.currentTime,0,'Clip starts at its beginning (no random seek)');
  events.canplay();assert.equal(plays,0,'No start before enough data');
  video.readyState=4;events.canplay();assert.equal(plays,1);assert(video.muted);
  // Leave and return: pause, then resume.
  observer([{isIntersecting:true},{isIntersecting:false}]);assert(video.paused&&pauses>0,'Newest observer record wins');
  observer([{isIntersecting:true}]);assert(!video.paused,'Resumes when visible again');
  document.hidden=true;docEvents.visibilitychange();assert(video.paused);
  document.hidden=false;docEvents.visibilitychange();assert(!video.paused,'Resumes on tab return');
  // A refused start is retried a bounded number of times, then a quiet button appears.
  video.pause();refuse=1;observer([{isIntersecting:true}]);await flush();assert(video.paused&&timers.length>0,'Retry scheduled');
  timers.pop()();assert(!video.paused,'Retry starts playback');
  video.pause();refuse=99;observer([{isIntersecting:true}]);
  for(let i=0;i<10;i++){await flush();if(timers.length)timers.pop()();}
  await flush();assert(after===button,'Manual play button after repeated refusal');assert(plays<20,'No endless retries');
  // A refused gesture (e.g. touchend after a scroll) must not use up the unlock; a later tap starts playback.
  docEvents.touchend();await flush();assert(video.paused&&docEvents.click,'Unlock survives a refused gesture');
  refuse=0;docEvents.click();assert(!video.paused,'Tap starts playback');
  events.playing();assert(!docEvents.click&&after===null,'Unlock listeners and button removed once playing');
  const previous=video.src;events.ended();assert.notEqual(video.src,previous);assert.equal(loads,2,'Only next selected clip loads');
  preference.matches=true;preference.change();const count=plays;video.readyState=4;events.canplay();assert.equal(plays,count);
 }
 console.log(file+': desktop/mobile, four random selections, start at beginning, bounded retries, visibility, reduced-motion passed');
}})();
