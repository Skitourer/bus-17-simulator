// @ts-check
/**
 * Music of the menu and of the loading screen of the game: one looping recording that goes on where the
 * menu left it when the game page opens, and fades out when the game starts. The volume rules are in
 * src/hd2d/sounds.js.
 */
import { musicResumeTime } from '../hd2d/sounds.js';

const FILE = 'assets/audio/menu-music.ogg';
/** sessionStorage key of the playing position, handed from the menu page to the game page */
const POSITION_KEY = 'bus17.musicTime';

/** The session storage, or null where it is blocked (some private modes throw on access). */
function session() {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** The looping music, at the position the previous page left it, saved again when this page closes. */
export function createMusic() {
  const music = new Audio(FILE);
  music.loop = true;
  music.currentTime = musicResumeTime(session()?.getItem(POSITION_KEY) ?? null);
  addEventListener('pagehide', () => session()?.setItem(POSITION_KEY, String(music.currentTime)));
  return music;
}

/**
 * Play the music at `gain`, or pause it at 0. Browsers refuse to play before the first click or key press
 * on the site: it then starts at that moment.
 * @param {HTMLAudioElement} music @param {number} gain 0 to 1
 */
export function playMusic(music, gain) {
  music.volume = gain;
  if (gain === 0) {
    music.pause();
    return;
  }
  const retry = () => playMusic(music, music.volume);
  music.play().catch(() => {
    addEventListener('pointerdown', retry, { once: true });
    addEventListener('keydown', retry, { once: true });
  });
}

/**
 * Lower the music to silence over `seconds`, then stop it for good.
 * @param {HTMLAudioElement} music @param {number} seconds
 */
export function fadeOutMusic(music, seconds) {
  const from = music.volume;
  const start = performance.now();
  const step = () => {
    const left = 1 - (performance.now() - start) / (seconds * 1000);
    if (left <= 0) {
      music.pause();
      music.removeAttribute('src');
      return;
    }
    music.volume = from * left;
    requestAnimationFrame(step);
  };
  step();
}
