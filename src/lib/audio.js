import soundtrack from '../assets/soundtrack.mp3';

const audio = new Audio(soundtrack);
audio.loop = true;
audio.volume = 0.3;
const EVENTS = ['click', 'keydown'];
const unlisten = () => EVENTS.forEach((e) => removeEventListener(e, startMusic));

export function startMusic() {
  unlisten();
  if (!audio.paused) return;
  // Autoplay diblokir: coba lagi pada klik atau tombol pertama.
  audio.play().catch((error) => {
    if (error.name === 'NotAllowedError') EVENTS.forEach((e) => addEventListener(e, startMusic));
  });
}
export function stopMusic() {
  unlisten();
  audio.pause();
  audio.currentTime = 0;
}