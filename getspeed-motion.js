// Local muted playlist. Loads only the current clip, once the section is near the viewport.
// Each clip starts at its beginning. WebKit can refuse muted autoplay (NotAllowedError); the old code
// never retried and offered nothing, leaving the still image. Now: bounded retries, a fresh try on
// load, the first user gesture, and a quiet play button.
(() => {
 const video=document.querySelector('.getspeed-background-video');
 if(!video)return;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 // Select once: resizing must not trigger a second video download.
 const videoDirectory='/assets/partners/getspeed/video/optimized/'+(matchMedia('(max-width: 760px)').matches?'mobile/':'');
 const clips=['VideoTouristenfahrten.mp4','VideoNLS.mp4','C3714_3_prob3.mp4','C3714_5_prob3.mp4'];
 const MAX_ATTEMPTS=6;
 let index=Math.floor(Math.random()*clips.length),visible=false,attempts=0,retryTimer=0,stallTimer=0,clipErrors=0,button=null;
 const allowed=()=>visible&&!reduced.matches&&!document.hidden;
 // autoplay: the browser starts each loaded clip itself as soon as its policy allows (src is set only when allowed()).
 video.muted=true;video.defaultMuted=true;video.autoplay=true;video.playsInline=true;
 function play(){
  clearTimeout(retryTimer);
  if(!allowed()){if(!video.paused)video.pause();return;}
  if(!video.getAttribute('src')){loadClip();return;}
  // Start only with enough data; 'canplay' calls play() again.
  if(!video.paused||video.readyState<3)return;
  video.play().catch(()=>{
   // A refused or interrupted start: a few spaced retries, then a quiet manual button.
   // Offer the quiet button early; silent retries continue (bounded) and remove it once playing.
   if(++attempts>=2)showButton();
   if(attempts<MAX_ATTEMPTS)retryTimer=setTimeout(play,Math.min(8000,1000*2**(attempts-1)));
  });
 }
 function loadClip(){
  clearTimeout(stallTimer);
  video.classList.remove('is-playing');
  video.preload='auto';
  video.src=videoDirectory+clips[index]+'?v=20261215'; // re-encoded 2026-12-15
  video.load();
 }
 function nextClip(){
  index=(index+1+Math.floor(Math.random()*(clips.length-1)))%clips.length;
  loadClip();
 }
 function showButton(){
  if(button)return;
  const lang=document.documentElement.lang;
  button=document.createElement('button');
  button.type='button';button.className='getspeed-video-play';button.textContent='▶';
  button.setAttribute('aria-label',lang==='de'?'Video abspielen':lang==='es'?'Reproducir vídeo':'Play video');
  button.addEventListener('click',()=>{attempts=0;video.play().catch(()=>{});});
  video.after(button);
 }
 video.addEventListener('canplay',play);
 video.addEventListener('playing',()=>{
  if(!allowed()){video.pause();return;}
  for(const type of unlockEvents)document.removeEventListener(type,unlock);
  attempts=0;clipErrors=0;clearTimeout(stallTimer);
  video.classList.add('is-playing');
  if(button){button.remove();button=null;}
 });
 // Buffering: the browser normally resumes by itself; if not within 8 s, reload this clip once more.
 video.addEventListener('waiting',()=>{
  clearTimeout(stallTimer);
  stallTimer=setTimeout(()=>{if(allowed()&&video.readyState<3&&attempts++<MAX_ATTEMPTS)loadClip();},8000);
 });
 // Paused by the browser (not by us) while it should run: try again, bounded.
 video.addEventListener('pause',()=>{if(allowed()&&!video.ended&&attempts<MAX_ATTEMPTS)retryTimer=setTimeout(play,800);});
 video.addEventListener('error',()=>{
  video.classList.remove('is-playing');
  if(++clipErrors<clips.length)nextClip();
 });
 video.addEventListener('ended',nextClip);
 // Use the newest record: one callback can hold both an enter and a leave.
 new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;play();},{rootMargin:'200px'}).observe(video.closest('section'));
 reduced.addEventListener('change',()=>{if(reduced.matches)video.classList.remove('is-playing');play();});
 document.addEventListener('visibilitychange',()=>{attempts=0;play();});
 // Fresh chances: when the page has finished loading, and on the first user gesture (which always permits play).
 window.addEventListener('load',()=>{attempts=0;play();},{once:true});
 // Kept until playback runs: a touchend that ends a scroll grants no permission and must not use the listener up.
 const unlockEvents=['pointerdown','pointerup','touchend','click','keydown'];
 const unlock=()=>{if(allowed()&&video.paused&&video.getAttribute('src'))video.play().catch(()=>{});};
 for(const type of unlockEvents)document.addEventListener(type,unlock,{passive:true});
})();
