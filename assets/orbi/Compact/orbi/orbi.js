/* Orbi — standalone custom element. Keep media/ next to this file. */
(() => {
  if (customElements.get('orbi-player')) return;
  const base = new URL('media/', document.currentScript.src);
  const media = (name, extension) => new URL(name + '.' + extension, base).href;
  const states = Object.freeze(Object.fromEntries([
    // name, frames at 24 fps, next state for one-shots, loop start frame (zero-based)
    ['idle', 352], ['listening', 342], ['thinking', 144, 'composing'],
    ['searching', 360, null, 38], ['composing', 177], ['working', 123, 'idle'],
    ['success', 61, 'idle'], ['resting', 143], ['dreaming', 128],
    ['speaking', 96], ['transcribing', 72], ['waiting', 144]
  ].map(([name, frames, next, start = 0]) => [name, Object.freeze({
    name, frames, next, start, duration:frames/24, loop:!next,
    thumbnail:media(name+'-thumb','webp'), still:media(name,'webp')
  })])));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  class OrbiPlayer extends HTMLElement {
    static states = states;
    static observedAttributes = ['state', 'paused', 'once'];
    #video;
    #rate = 1;
    #userPlay = false;
    #active = false;
    #disc;
    #reduceChanged = () => { this.#userPlay = false; this.#load(); };
    constructor() {
      super();
      this.attachShadow({mode:'open'}).innerHTML = `
        <style>
          :host {display:inline-block;width:240px;aspect-ratio:1;vertical-align:middle}
          :host([hidden]) {display:none}
          .float {width:100%;height:100%;animation:float 6s ease-in-out infinite;
            animation-play-state:paused}
          :host([data-playing]) .float {animation-play-state:running}
          @keyframes float {0%,100% {transform:translateY(0)} 50% {transform:translateY(var(--orbi-lift,-2%))}}
          @media (prefers-reduced-motion: reduce) {.float {animation:none}}
          .disc {width:100%;height:100%;border-radius:50%;clip-path:circle(50%);position:relative;
            background:#080e27 center/cover no-repeat;isolation:isolate}
          img,video,.disc:after {position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
          .disc:after {content:"";border-radius:50%;box-shadow:inset 0 0 0 1px #9ad3ff70,
            inset 0 0 9px #539bff80,inset 0 0 2px 1px #5c7cfd80}
        </style>
        <div class="float"><div class="disc"></div></div>`;
      this.#disc=this.shadowRoot.querySelector('.disc');
    }
    connectedCallback() {
      this.#active=true;
      reduce.addEventListener('change', this.#reduceChanged);
      this.#load();
    }
    disconnectedCallback() {
      this.#active=false;
      reduce.removeEventListener('change', this.#reduceChanged);
      this.#video=null;
      for(const item of this.#disc.children) item.pause?.();
      this.#disc.replaceChildren();
    }
    attributeChangedCallback(name, before, after) {
      if (!this.#active || before===after) return;
      if (name==='state') this.#load();
      if (name==='once') this.#syncLoop();
      if (name==='paused') {
        if (after===null) this.play();
        else this.pause();
      }
    }
    get state() {
      const name=this.getAttribute('state');
      return Object.hasOwn(states,name) ? name : 'idle';
    }
    set state(value) {
      if (!Object.hasOwn(states,value)) throw new RangeError('Unknown Orbi state '+value);
      this.setAttribute('state',value);
    }
    get duration() {return states[this.state].duration}
    get currentTime() {return this.#video?.currentTime || 0}
    set currentTime(seconds) {
      if (!this.#video) {this.pause(); this.#userPlay=true; this.#load()}
      if(this.#video) this.#video.currentTime=Math.max(0,Math.min(seconds,this.duration-1/48));
    }
    get paused() {return !this.hasAttribute('data-playing')}
    get playbackRate() {return this.#rate}
    set playbackRate(value) {
      if (!(value>=0.25 && value<=4)) throw new RangeError('Use a speed between 0.25 and 4');
      this.#rate=Number(value);
      if(this.#video) this.#video.playbackRate=this.#rate;
      this.#disc.parentNode.getAnimations().forEach(a=>a.playbackRate=this.#rate);
    }
    play() {
      this.#userPlay=true;
      if(this.hasAttribute('paused')) {this.removeAttribute('paused'); return}
      if(!this.#video) this.#load();
      else this.#start(this.#video);
    }
    pause() {
      if (!this.hasAttribute('paused')) {this.setAttribute('paused','');return}
      this.#video?.pause();
      this.#playing(false);
    }
    restart() {this.currentTime=0; this.play()}
    #send(name) {
      this.dispatchEvent(new CustomEvent(name,{detail:{state:this.state},bubbles:true}));
    }
    #playing(value) {
      if(this.paused===!value) return;
      this.toggleAttribute('data-playing',value);
      this.#send('orbplayback');
    }
    #start(video) {
      if(this.hasAttribute('paused')) return;
      video.play().catch(error=>{
        if(video!==this.#video || error.name==='AbortError') return;
        this.#playing(false);
        if(error.name!=='NotAllowedError') this.#send('orberror');
      });
    }
    #syncLoop() {
      const config=states[this.state];
      if (this.#video) this.#video.loop=config.loop && !config.start && !this.hasAttribute('once');
    }
    #load() {
      if(!this.#active) return;
      const config=states[this.state];
      const still=reduce.matches && !this.#userPlay;
      const previous=this.#disc.lastElementChild;
      // Discard old pending transitions, keeping the most recent visible layer.
      const visible=Array.from(this.#disc.children).reverse().find(el=>el.dataset.ready);
      for(const el of [...this.#disc.children]) {
        if(el!==visible) { el.pause?.(); el.remove() }
      }
      const item=document.createElement(still?'img':'video');
      this.#video=still?null:item;
      this.#playing(false);
      if(!previous) this.#disc.style.backgroundImage='url("'+config.still+'")';
      item.style.opacity='0';
      this.#disc.append(item);
      const reveal=()=>{
        if(this.#disc.lastElementChild!==item) return;
        item.dataset.ready='true';
        item.style.opacity='1';
        const removeOld=()=>{
          if(this.#disc.lastElementChild!==item) return;
          visible?.pause?.(); visible?.remove();
          this.#disc.style.backgroundImage='none';
        };
        if(visible&&!reduce.matches) {
          const fade=item.animate([{opacity:0},{opacity:1}],{
            duration:this.state==='searching'?190:380,easing:'ease-in-out'
          });
          fade.onfinish=removeOld;
        } else removeOld();
      };
      item.onerror=()=>{
        if(this.#disc.lastElementChild!==item) return;
        this.#playing(false);
        if(!still) {item.poster=config.still;reveal()}
        this.#send('orberror');
      };
      if(still) {
        item.alt='';
        item.onload=reveal;
        item.src=config.still;
      } else {
        item.muted=true;
        item.playsInline=true;
        item.preload='auto';
        item.disablePictureInPicture=true;
        item.defaultPlaybackRate=item.playbackRate=this.#rate;
        this.#syncLoop();
        item.onloadeddata=reveal;
        item.onplaying=()=>{if(this.#video===item) this.#playing(true)};
        item.onpause=()=>{if(this.#video===item) this.#playing(false)};
        item.onended=()=>{
          if(this.#video!==item) return;
          this.#send('orbend');
          if(this.#video!==item || this.hasAttribute('once')) return;
          if(config.next) this.state=config.next;
          else {item.currentTime=config.start/24;this.#start(item)}
        };
        item.src=media(this.state,'mp4');
        this.#start(item);
      }
      this.#send('orbchange');
    }
  }
  customElements.define('orbi-player',OrbiPlayer);
})();
