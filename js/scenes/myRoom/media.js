const RAIN_IMAGE = 'js/scenes/myRoom/rain.png';
const RAIN_AUDIO = 'https://upload.wikimedia.org/wikipedia/commons/4/41/Rain_against_the_window.ogg';

const TRACKS = [
   { name: 'Gymnopedie', credit: 'Satie', url: 'js/scenes/myRoom/audio/gymnopedie.ogg' },
   { name: 'Goldberg Aria', credit: 'Bach', url: 'js/scenes/myRoom/audio/goldberg-aria.ogg' },
];

let live = null;

function noise(ctx) {
   const rate = ctx.sampleRate;
   const buffer = ctx.createBuffer(2, rate * 2, rate);
   for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
         const white = Math.random() * 2 - 1;
         low = low * 0.96 + white * 0.04;
         const tick = Math.random() < 0.003 ? white : 0;
         data[i] = low * 0.45 + tick * 0.55;
      }
   }
   return buffer;
}

function stop(source) {
   if (!source) return;
   try { source.stop(); } catch (e) { /* already stopped */ }
}

export function createMedia() {
   if (live) {
      live.stopAll();
      if (live.close) live.close();
   }
   let ctx = null;
   let musicGain = null;
   let rainGain = null;
   const songs = [];
   let rainBuffer = null;
   let realRain = null;
   let musicSource = null;
   let rainSource = null;
   let musicTrack = -1;
   let musicOn = false;
   let rainOn = false;
   const image = new Image();

   image.src = RAIN_IMAGE;
   function ensure() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!ctx) {
         ctx = new AudioCtx();
         musicGain = ctx.createGain();
         musicGain.connect(ctx.destination);
         rainGain = ctx.createGain();
         rainGain.connect(ctx.destination);
         rainBuffer = noise(ctx);
         TRACKS.forEach((track, index) => {
            fetch(track.url)
               .then(response => response.arrayBuffer())
               .then(bytes => ctx.decodeAudioData(bytes))
               .then(buffer => {
                  songs[index] = buffer;
                  if (musicOn && musicTrack === index) startMusic();
               })
               .catch(error => console.warn(track.name, error));
         });
         image.src = RAIN_IMAGE;
         fetch(RAIN_AUDIO)
            .then(response => response.arrayBuffer())
            .then(bytes => ctx.decodeAudioData(bytes))
            .then(buffer => {
               realRain = buffer;
               if (rainOn) startRain();
            })
            .catch(error => console.warn('rain audio', error));
      }
      if (ctx.state === 'suspended') ctx.resume();
      return true;
   }

   function startLoop(buffer, gain) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
      return source;
   }

   function startMusic() {
      stop(musicSource);
      musicSource = null;
      if (!musicOn || !songs[musicTrack]) return;
      musicSource = startLoop(songs[musicTrack], musicGain);
   }

   function startRain() {
      stop(rainSource);
      rainSource = null;
      if (!rainOn) return;
      rainSource = startLoop(realRain || rainBuffer, rainGain);
   }

   const api = {
      image,
      tracks: TRACKS,
      ensure,
      stopAll() {
         stop(musicSource);
         stop(rainSource);
         musicSource = null;
         rainSource = null;
         musicOn = false;
         rainOn = false;
      },
      setMusic({ track, playing, volume }) {
         if (!ensure()) return;
         musicGain.gain.value = Math.max(0, Math.min(1, volume)) * 0.45;
         const next = ((track % TRACKS.length) + TRACKS.length) % TRACKS.length;
         if (next === musicTrack && !!playing === musicOn) return;
         musicTrack = next;
         musicOn = !!playing;
         startMusic();
      },
      setRain(on) {
         if (!ensure()) return;
         rainGain.gain.value = 0.55;
         if (!!on === rainOn) return;
         rainOn = !!on;
         startRain();
      },
      close() {
         api.stopAll();
         if (ctx) ctx.close();
      },
      chime() {
         if (!ensure()) return;
         const now = ctx.currentTime;
         [880, 1174].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            osc.connect(gain);
            gain.connect(ctx.destination);
            const t = now + i * 0.18;
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
            osc.start(t);
            osc.stop(t + 0.6);
         });
      },
   };
   live = api;
   return api;
}
