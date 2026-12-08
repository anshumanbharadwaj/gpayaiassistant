import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {Orb} from 'orb-ui';

let container;
let root;
let state = 'idle';
let volume = 0;

function renderBars({rootProps, activity}) {
  return createElement('div', {
    ...rootProps,
    className: 'voice-bars',
    style: {'--input': activity}
  }, [0, 1, 2, 3].map(index => createElement('i', {key: index})));
}

function draw() {
  root?.render(createElement(Orb, {
    interactive: false,
    renderTheme: renderBars,
    signal: {state, inputVolume: volume, outputVolume: state === 'speaking' ? 0.4 : 0}
  }));
}

export function showVoiceBars(element, phase) {
  if (element !== container) {
    root?.unmount();
    container = element;
    root = element ? createRoot(element) : null;
  }
  state = phase === 'processing' ? 'thinking' : phase;
  volume = 0;
  draw();
}

export function updateVoiceLevel(level) {
  if (state !== 'listening' || Math.abs(level - volume) < 0.035) return;
  volume = level;
  draw();
}
