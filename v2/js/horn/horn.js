// Woodshed v2 — an electric sax, if one is plugged in (docs/v2.md "The
// electric horn"; boss, 2026-12-23).
//
// THE RULE: the app is for any sax and works the same without this folder's
// help. Everything about the electric one — MIDI, the breath gate,
// calibration, latency, its box in Settings, its icon — stays in js/horn/.
// main.js is the only file that imports it, and gets one thing out of it: a
// note played, already WRITTEN (what he fingers) and timed. An exercise that
// can use a note takes it by the door a tap uses; it never asks whether a
// horn is there. No horn is the normal case: no warning, no empty slot.
// tests/v2.spec.js guards the separation.
//
// The transposition is the app's own setting, "Your sax" (drone.js HORNS):
// calibrating only picks it — he plays a middle C, the pitch that arrives
// says which sax the horn is being. So a horn set as the sax chosen (tenor by
// default) is read right with no calibration at all.

import { connectMidi } from './midi.js';
import { startLatency, stopLatency, latencyNote, measuring } from './latency.js';
import { HORNS } from '../drone.js';
import { NOTES, WRITTEN_MIDDLE_C, pc, writtenPc } from '../music.js';

const LATENCY_KEY = 'woodshed.v2.hornLatency';   // ms, this device (the phone and its cable are part of it)
const TAKES = 8;                                 // latency.js's

const PANEL = `<div class="small-note" id="hornStatus"></div>
  <div class="fieldrow"><button type="button" id="hornConnect">Connect</button><button type="button" id="hornCalib">Set my sax from the horn</button><button type="button" id="hornLatency">Measure latency</button></div>
  <div class="horndots" id="hornDots" hidden>${'<i></i>'.repeat(TAKES)}</div>
  <div class="small-note" id="hornSay" aria-live="polite"></div>`;

// The sax whose written middle C sounds `midi`: by pitch class, the nearest
// octave telling a tenor from a soprano. Null: no sax there is.
export function saxOf(midi) {
  const sounding = midi - WRITTEN_MIDDLE_C;
  const far = id => Math.abs(HORNS[id].sounding - sounding);
  return Object.keys(HORNS).filter(id => pc(HORNS[id].offset) === pc(sounding)).sort((a, b) => far(a) - far(b))[0] ?? null;
}

// box: Settings' empty box, filled here. icon: shown while a horn is
// connected. sax(): the sax chosen (a HORNS id); setSax(id): choose it.
// onNote({written (pitch class), at (page time, latency taken off), midi and
// offset (raw, for the log)}): a note played.
// Returns leave(): Settings is left — calibrating or measuring stops.
export function mountHorn({ box, icon, sax, setSax, onNote }) {
  box.innerHTML = PANEL;
  const $ = s => box.querySelector(s);
  let connected = false, calibrating = false;
  let latency = (() => { try { return Number(localStorage.getItem(LATENCY_KEY)) || 0; } catch { return 0; } })();

  const say = html => { $('#hornSay').innerHTML = html; };
  function idle() {
    calibrating = false;
    stopLatency();
    $('#hornCalib').textContent = 'Set my sax from the horn';
    $('#hornDots').hidden = true;
    $('#hornLatency').disabled = $('#hornCalib').disabled = false;
    say(connected ? `Read as: ${HORNS[sax()].name} · latency ${latency} ms. Play a note to check it.` : '');
  }

  function note(midi) {
    const at = performance.now() - latency;
    if (measuring()) return latencyNote();
    if (calibrating) {
      const id = saxOf(midi);
      if (!id) return say('That isn’t a C on any sax here. Play middle C: third space of the staff.');
      setSax(id);
      return idle();
    }
    const { offset, name } = HORNS[sax()];
    const written = writtenPc(midi, offset);
    say(`${name} · latency ${latency} ms · you’re playing <b>${NOTES[written]}</b>`);
    onNote({ written, at, midi, offset });
  }

  function status({ state, names, error }) {
    connected = state === 'connected';
    icon.hidden = !connected;
    $('#hornStatus').textContent = {
      unsupported: 'This browser can’t hear one: it takes Chrome, on Android or a computer. Everything works without.',
      denied: 'Chrome was told not to let the app hear it: allow MIDI by the icon left of the address, then reload.',
      // Chrome keeps this failure until it's fully restarted (docs/midi.md):
      // Connect can't mend it, so the words say what does.
      failed: error?.startsWith('InvalidStateError')
        ? 'Android’s MIDI service didn’t start. Force-stop Chrome (Settings → Apps → Chrome), plug the horn in again, reopen.'
        : `It couldn’t connect: ${error}`,
      none: 'None plugged in. Plug one in and it’s picked up by itself.',
      connected: `Connected: ${names.join(', ')}`,
      off: 'Optional. With one plugged in, Degrees hears the notes you play.',
    }[state];
    $('#hornConnect').hidden = !['off', 'failed', 'denied'].includes(state);
    $('#hornCalib').hidden = $('#hornLatency').hidden = !connected;
    idle();                                      // pulled out mid-measure: over
  }
  const connect = () => connectMidi(note, status);

  $('#hornConnect').addEventListener('click', connect);
  $('#hornCalib').addEventListener('click', () => {
    if (calibrating) return idle();              // a second tap: never mind
    calibrating = true;
    $('#hornLatency').disabled = true;
    $('#hornCalib').textContent = 'Cancel';
    say('Play middle C: third space of the staff.');
  });
  $('#hornLatency').addEventListener('click', () => {
    $('#hornLatency').disabled = $('#hornCalib').disabled = true;
    $('#hornDots').hidden = false;
    $('#hornDots').querySelectorAll('i').forEach(d => d.classList.remove('on'));
    say('4 clicks to count in, then blow any note on each of the next 8.');
    startLatency({
      onProgress: n => $('#hornDots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < n)),
      onDone: res => {
        if (!res.error) {
          latency = res.latency;
          try { localStorage.setItem(LATENCY_KEY, String(latency)); } catch { /* blocked: this session only */ }
        }
        idle();
        say(res.error || `Latency ${latency} ms (±${res.spread} ms over ${res.n} notes), saved.`);
      },
    });
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) idle(); });

  // At start: only where MIDI is already allowed. Asking makes Chrome put up
  // a permission box, and someone without an electric horn should never see
  // one; they'd tap Connect.
  status({ state: navigator.requestMIDIAccess ? 'off' : 'unsupported', names: [] });
  navigator.permissions?.query({ name: 'midi' }).then(p => { if (p.state === 'granted') connect(); }).catch(() => { /* can't tell: Connect asks */ });

  return { leave: idle };
}
