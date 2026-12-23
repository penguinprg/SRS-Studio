'use strict';

const appVersion = '1.0.0';
const paths = {
  drum: '<ellipse cx="12" cy="9" rx="8" ry="5"/><path d="M4 9v9c3 5 13 5 16 0V9M7 13v7m5-6v7m5-8v7M5 2l5 6m9-6-5 6"/>',
  piano: '<path d="M3 4h16l2 4v10H3zM3 8h18M3 13h18M7 13v5m5-5v5m5-5v5M5 18v4m14-4v4M6 13v2m5-2v2m5-2v2"/>',
  folder: '<path d="M2 6h8l2 3h10v11H2zM2 6V4h8l2 2h8v3"/>',
  save: '<path d="M4 3h13l3 3v15H4zM8 3v7h8V3M8 21v-7h8v7"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 8a3 3 0 1 1 4 4c-1 1-1 2-1 3m0 3h.01"/>',
  sound: '<path d="M2 12h3m2-3v6m3-11v16m3-13v10m3-7v4m3-6v8m3-5v2"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M6 10v2a6 6 0 0 0 12 0v-2M12 18v4m-4 0h8"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="1"/><path d="M12 17v4m-5 0h10M8 10h2l2-3 2 6 2-3"/>',
  both: '<rect x="9" y="3" width="13" height="13" rx="1"/><path d="M15 16v5m-3 0h6M2 8a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0zM4 15v5m-2 0h4"/>',
  gear: '<path d="M10 2h4l.6 2.8 1.7.9 2.7-.9 2 3.4-2.1 1.9v1.8l2.1 1.9-2 3.4-2.7-.9-1.7.9L14 20h-4l-.6-2.8-1.7-.9-2.7.9-2-3.4 2.1-1.9v-1.8L3 8.2l2-3.4 2.7.9 1.7-.9z" transform="translate(0 1)"/><circle cx="12" cy="12" r="3"/>',
  edit: '<path d="m4 16 12-13 5 5L8 21l-5 1zM13 6l5 5M4 16l4 5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  play: '<path d="M7 4l14 8-14 8z"/>',
  pause: '<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>',
  loop: '<path d="M17 5a8 8 0 0 0-12 6m11-9 3 4-5 1M7 19a8 8 0 0 0 12-6m-11 9-3-4 5-1"/>',
  start: '<path d="M4 4v16M19 5 8 12l11 7z"/>',
  export: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>'
};
const $ = (id) => document.getElementById(id);
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);
const icon = (kind) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (paths[kind] || paths.sound) + '</svg>';
const uid = () => crypto.randomUUID();
const button = (action, label, symbol, style = '') => {
  const text = escape(style === 'track-name' ? label : tr(label));
  return `<button type="button" data-act="${action}" class="${style}" title="${text}" aria-label="${text}">${symbol ? icon(symbol) + (style.includes('labeled') ? '<span>' + text + '</span>' : '') : text}</button>`;
};
const menu = (label, items, symbol) =>
  `<details><summary title="${escape(tr(label))}" aria-label="${escape(tr(label))}">${symbol ? icon(symbol) + '<span>' + escape(tr(label)) + '</span>' : escape(tr(label))}</summary><div class="dropdown">${items.map(([action, name, itemIcon]) => button(action, name,itemIcon,itemIcon ? 'labeled' : '')).join('')}</div></details>`;

const newProject = (name) => ({ name, cards: [], tracks: [], version: 1 });
let project = newProject('Unbenannt');
let mode = 'studio';
let selectedCard = '';
let selectedTrack = '';
let selectedClip = '';
let status = '';
let audioContext;
let studioPlayer;
let studioPosition = 0;
let studioLoop = false;
let recording;
let requestPending = false;
let fileHandle;
let activeImport;
let clipboard;
const undo = [];
const redo = [];
const cardPlayers = new Map();
const decoded = new Map();
const preferences = {
  volume: () => Number(localStorage.srsVolume ?? 100) / 100,
  output: () => localStorage.srsOutput || '',
  apply() {
    document.documentElement.lang = localStorage.srsLanguage || 'de';
    document.documentElement.dataset.theme = localStorage.srsTheme || 'slate';
    document.documentElement.dataset.zoom = localStorage.srsZoom || '100';
  }
};
let studioGain;

const card = () => project.cards.find((entry) => entry.id === selectedCard);
const track = () => project.tracks.find((entry) => entry.id === selectedTrack);
const clip = () => track()?.clips.find((entry) => entry.id === selectedClip);
function changed(edit) {
  undo.push(JSON.stringify(project));
  redo.length = 0;
  edit();
  if (studioPlayer) pauseStudio();
  studioPosition = 0;
  render();
}
function tell(message) {
  status = message;
  render();
}
function wave(audio) {
  if (!audio?.peaks?.length) return '';
  const width = audio.peaks.length;
  const lines = audio.peaks.map((peak, index) =>
    `M${index + .5} ${25 - peak * 24}v${peak * 48}`).join('');
  return `<svg class="wave" viewBox="0 0 ${width} 50" preserveAspectRatio="none" aria-hidden="true"><path d="${lines}" vector-effect="non-scaling-stroke"/></svg>`;
}
function render() {
  $('global-settings').innerHTML = icon('gear') + '<span>' + escape(tr('Einstellungen')) + '</span>';
  $('switch').textContent = mode === 'studio' ? 'Repeater' : 'Studio';
  const file = menu('Datei', [['new','Projekt erstellen …','plus'],['open','Projekt öffnen …','folder'],['save','Speichern','save'],['saveAs','Speichern unter …','save'],['export','Exportieren …','export']]);
  const insert = mode === 'studio' ? menu('Einfügen', [['trackAdd','Neue Spur'],['clipImport','Audiodatei …']]) : '';
  const edits = mode === 'studio'
    ? [['cut','Ausschneiden'],['copy','Kopieren'],['paste','Einfügen'],['duplicateClip','Clip duplizieren'],['split','Clip an Wiedergabeposition teilen'],['deleteClip','Clip löschen']]
    : [['cardEdit','Karten bearbeiten'],['cardDuplicate','Karte duplizieren'],['cardDelete','Karte löschen']];
  $('menus').innerHTML = file + insert + menu('Bearbeiten', [['undo','Rückgängig'],['redo','Wiederherstellen'],...edits])
    + menu('Hilfe', [['helpStudio','Studio verwenden','help'],['helpRepeater','Repeater verwenden','help'],['shortcuts','Tastenkürzel'],['about','Über SRS Studio']]);
  $('work').innerHTML = mode === 'studio' ? renderStudio() : renderRepeater();
}
function transport(items) {
  return '<footer class="transport">' + items + '<span class="status" role="status">' + escape(tr(status || project.name)) + '</span></footer>';
}
function renderStudio() {
  return '<div class="tracks">' + project.tracks.map((row) =>
    `<section class="track"><div class="track-head ${row.id === selectedTrack ? 'selected' : ''}">
    ${button('trackEdit:' + row.id, row.name, null, 'track-name')}${icon(row.symbol)}</div>
    <div class="lane" data-track="${row.id}">${row.clips.map((entry) =>
      `<button class="clip ${entry.id === selectedClip ? 'selected' : ''}" style="width:${Math.max(130, Math.min(850, entry.duration * 65))}px" data-act="clipSelect:${row.id}:${entry.id}"><span class="clip-title" title="${escape(entry.name)}">${escape(entry.name)}</span>${wave(entry)}</button>`).join('')}
    ${button('clipImport:' + row.id, 'Audio hinzufügen', 'plus')}</div></section>`).join('')
    + button('trackAdd','Spur hinzufügen','plus','add-track')
    + (project.tracks.length ? '' : '<div class="empty studio-empty">' + tr('Keine Spuren') + '</div>') + '</div>'
    + transport(button('rewind','Zum Anfang','start') + button('studioPlay','Abspielen','play')
      + button('pause','Pause','pause') + button('studioLoop','Wiederholen','loop',studioLoop ? 'selected' : '')
      + button('export','Exportieren','export'));
}
function renderRepeater() {
  const cards = project.cards.map((entry) => {
    const playing = cardPlayers.get(entry.id);
    return `<article class="card ${entry.id === selectedCard ? 'selected' : ''}">
      <div class="caption"><b>${escape(entry.name)}</b>${button('cardEdit:' + entry.id,'Karte bearbeiten','edit')}</div>
      <button class="card-main" data-act="cardSelect:${entry.id}" aria-label="${escape(entry.name)} auswählen"><span>${escape(entry.type)}</span>${icon(entry.symbol)}</button>
      <div class="keys">
        ${button('cardPlay:' + entry.id,entry.key || '–')}
        <button data-act="cardLoop:${entry.id}" title="${tr('Wiederholen')}"><small>${document.documentElement.lang === 'de' ? 'Strg' : 'Ctrl'} +</small>${escape(entry.key || '–')}</button>
        ${button('cardEdit:' + entry.id,'Tastenbelegung bearbeiten','edit')}
      </div>
      <div class="card-buttons">
        ${button('cardLoop:' + entry.id,'Wiederholen','loop',playing?.loop ? 'selected' : '')}
        ${button('cardPlay:' + entry.id,'Abspielen','play',playing && !playing.loop ? 'selected' : '')}
      </div><div class="card-actions">${button('cardSound:' + entry.id,'Kartensound','sound','labeled')}
      ${button('cardEdit:' + entry.id,'Karteneinstellungen','gear','labeled')}</div></article>`;
  }).join('');
  const tools = button('cardAdd','Neue Karte','plus','labeled')
    + button('record',recording?.source === 'mic' ? 'Aufnahme beenden' : 'Mikrofon','mic',recording?.source === 'mic' ? 'labeled recording' : 'labeled')
    + button('monitorRecord',recording?.source === 'monitor' ? 'Aufnahme beenden' : 'Monitoraufnahme','screen',recording?.source === 'monitor' ? 'labeled recording' : 'labeled')
    + button('mixedRecord',recording?.source === 'mixed' ? 'Aufnahme beenden' : 'Monitor + Mikrofon','both',recording?.source === 'mixed' ? 'labeled recording' : 'labeled')
    + button('settings','Einstellungen','gear','labeled') + button('cardEdit','Karten bearbeiten','edit','labeled')
    + menu('Weitere Optionen', [['cardDuplicate','Karte duplizieren'],['cardImport','Audiodatei laden …','folder'],['cardExport','Kartensound exportieren …','export'],['removeAudio','Aufnahme entfernen'],['cardDelete','Karte löschen']], 'more');
  return `<section class="repeater"><aside class="toolbar">${tools}</aside>
    <div class="repeater-board ${cards ? '' : 'board-empty'}"><div class="monitor" aria-label="${tr('Wellenanzeige')}">${wave(card()?.audio)}</div>
    ${cards || '<div class="empty no-cards">' + tr('Keine Karten') + '</div>'}</div></section>` + transport('');
}

function show(title, fields, submit, confirm = 'OK') {
  $('form').innerHTML = `<h2>${escape(tr(title))}</h2><div class="fields">${fields}</div>
    <div class="dialog-actions">${button('dialogClose',submit ? 'Abbrechen' : 'Schließen')}${submit ? `<button type="submit" class="primary">${tr(confirm)}</button>` : ''}</div>`;
  $('form').onsubmit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    $('dialog').close();
    Promise.resolve().then(() => submit?.(values)).catch(reportError);
  };
  $('dialog').showModal();
}
const input = (name, label, value = '', size = 100, required = true) =>
  `<label>${tr(label)}<input name="${name}" value="${escape(value)}" maxlength="${size}" ${required ? 'required' : ''}></label>`;
function choose(name,label,value,options) {
  return `<label>${tr(label)}<select name="${name}">${options.map(([key, text]) =>
    `<option value="${escape(key)}" ${key === value ? 'selected' : ''}>${escape(tr(text))}</option>`).join('')}</select></label>`;
}
const instruments = [['drum','Trommel'],['piano','Klavier'],['sound','Wellenform']];
function editCard(entry) {
  show(entry ? 'Karte bearbeiten' : 'Repeater erstellen',
    input('name','Name',entry?.name) + input('type','Typ',entry?.type)
    + choose('symbol','Symbol',entry?.symbol || 'sound',instruments) + input('key','Taste',entry?.key,1,false),
    (values) => {
      values.key = values.key.trim().toUpperCase();
      if (values.key && !/^[A-Z0-9]$/.test(values.key)) return tell('Wähle einen Buchstaben oder eine Ziffer.');
      if (values.key && project.cards.some((item) => item.id !== entry?.id && item.key === values.key)) return tell('Diese Taste ist bereits belegt.');
      changed(() => {
        if (entry) Object.assign(entry,values);
        else {
          selectedCard = uid();
          project.cards.push({ ...values, id: selectedCard });
        }
      });
    },entry ? 'Speichern' : 'Erstellen');
}
function editTrack(entry) {
  show(entry ? 'Spur bearbeiten' : 'Spur hinzufügen',input('name','Name',entry?.name)
    + choose('symbol','Symbol',entry?.symbol || 'sound',instruments), (values) => changed(() => {
      if (entry) Object.assign(entry,values);
      else {
        selectedTrack = uid();
        selectedClip = '';
        project.tracks.push({ ...values, id: selectedTrack, clips: [] });
      }
    }),entry ? 'Speichern' : 'Erstellen');
}
function audioBytes(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function context() {
  if (!audioContext) {
    audioContext = new AudioContext();
    studioGain = audioContext.createGain();
    studioGain.connect(audioContext.destination);
    studioGain.gain.value = preferences.volume();
    if (preferences.output() && audioContext.setSinkId) {
      await audioContext.setSinkId(preferences.output()).catch(() => {});
    }
  }
  await audioContext.resume();
  return audioContext;
}
async function decode(data) {
  if (!decoded.has(data)) {
    const ctx = await context();
    const buffer = await (await fetch(data)).arrayBuffer();
    decoded.set(data,await ctx.decodeAudioData(buffer));
  }
  return decoded.get(data);
}
async function readAudio(file) {
  const data = await audioBytes(file);
  const buffer = await decode(data);
  const samples = buffer.getChannelData(0);
  const peaks = Array.from({length:96},(_, index) => {
    let peak = 0;
    const start = Math.floor(index * samples.length / 96);
    const end = Math.floor((index + 1) * samples.length / 96);
    for (let i = start; i < end; i++) peak = Math.max(peak,Math.abs(samples[i]));
    return Math.max(.025,peak);
  });
  return { data, duration: buffer.duration, offset: 0, peaks };
}
function stopCard(id) {
  const playing = cardPlayers.get(id);
  if (!playing) return;
  cardPlayers.delete(id);
  playing.audio.pause();
}
async function playCard(entry, loop) {
  if (!entry?.audio) return tell('Diese Karte enthält noch keinen Sound.');
  const current = cardPlayers.get(entry.id);
  stopCard(entry.id);
  if (current?.loop === loop) return render();
  const audio = new Audio(entry.audio.data);
  audio.loop = loop;
  audio.volume = preferences.volume();
  const player = {audio,loop};
  cardPlayers.set(entry.id,player);
  audio.onended = () => {
    if (cardPlayers.get(entry.id) === player) cardPlayers.delete(entry.id);
    render();
  };
  try {
    if (preferences.output() && audio.setSinkId) await audio.setSinkId(preferences.output());
    await audio.play();
  }
  catch (error) { if (cardPlayers.get(entry.id) === player) cardPlayers.delete(entry.id); throw error; }
  render();
}
async function recordCard(source = 'mic') {
  if (recording) {
    if (recording.recorder.state === 'recording') recording.recorder.stop();
    return;
  }
  if (requestPending) return;
  const entry = card();
  if (!entry) return tell('Wähle zuerst eine Karte aus.');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return tell('Dieser Startmodus unterstützt keine Mikrofonaufnahme.');
  requestPending = true;
  const inputs = [];
  let mixer;
  const release = () => {
    inputs.forEach((stream) => stream.getTracks().forEach((item) => item.stop()));
    if (mixer) mixer.close().catch(() => {});
  };
  try {
    if (source !== 'mic') {
      if (!navigator.mediaDevices.getDisplayMedia) return tell('Die Bildschirmfreigabe ist hier nicht verfügbar. Starte SRS Studio über den Windows-Starter.');
      const display = await navigator.mediaDevices.getDisplayMedia({
        video:true, audio:true, systemAudio:'include', windowAudio:'system'
      });
      inputs.push(display);
      if (!display.getAudioTracks().length) {
        return tell('Die Freigabe enthält keinen Ton. Wähle einen Bildschirm oder Edge-Tab und aktiviere die Audiofreigabe.');
      }
    }
    if (source !== 'monitor') {
      inputs.push(await navigator.mediaDevices.getUserMedia({
        audio:localStorage.srsMic ? {deviceId:{exact:localStorage.srsMic}} : true
      }));
    }
    if (!project.cards.includes(entry)) return;
    let stream = new MediaStream(inputs[0].getAudioTracks());
    if (inputs.length > 1) {
      mixer = new AudioContext();
      await mixer.resume();
      const destination = mixer.createMediaStreamDestination();
      inputs.forEach((input) => {
        const audio = new MediaStream(input.getAudioTracks());
        const volume = mixer.createGain();
        volume.gain.value = .5;
        mixer.createMediaStreamSource(audio).connect(volume).connect(destination);
      });
      stream = destination.stream;
    }
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    inputs.forEach((input) => input.getTracks().forEach((item) => item.addEventListener('ended',() => {
      if (recorder.state === 'recording') recorder.stop();
    })));
    recorder.ondataavailable = ({data}) => { if (data.size) chunks.push(data); };
    recorder.onstop = async () => {
      release();
      try {
        if (!chunks.length || !project.cards.includes(entry)) return;
        const audio = await readAudio(new Blob(chunks,{type:recorder.mimeType}));
        if (!project.cards.includes(entry)) return;
        stopCard(entry.id);
        changed(() => { entry.audio = audio; });
        status = 'Aufnahme gespeichert: ' + entry.name;
      } catch (error) { reportError(error); }
      finally { recording = null; render(); }
    };
    recorder.start();
    recording = { recorder, source };
    stopCard(entry.id);
    tell('Aufnahme läuft: ' + entry.name + '. Zum Beenden erneut auf den Aufnahmeknopf klicken.');
  } finally {
    requestPending = false;
    if (!recording) release();
  }
}
function studioTimeline() {
  return project.tracks.flatMap((row) => {
    let at = 0;
    return row.clips.map((entry) => {
      const event = { ...entry, at };
      at += entry.duration;
      return event;
    });
  });
}
function studioLength(timeline) {
  return timeline.reduce((max, entry) => Math.max(max,entry.at + entry.duration),0);
}
function schedule(ctx, destination, timeline, start, position) {
  const sources = [];
  for (const entry of timeline) {
    const skipped = Math.max(0,position - entry.at);
    if (skipped >= entry.duration) continue;
    const source = ctx.createBufferSource();
    source.buffer = decoded.get(entry.data);
    source.connect(destination);
    source.start(start + Math.max(0,entry.at - position),entry.offset + skipped,entry.duration - skipped);
    sources.push(source);
  }
  return sources;
}
function pauseStudio() {
  if (!studioPlayer) return;
  const playing = studioPlayer;
  studioPlayer = null;
  studioPosition = Math.max(0,playing.position + audioContext.currentTime - playing.started);
  clearTimeout(playing.timer);
  playing.sources.forEach((source) => source.stop());
}
async function playStudio() {
  if (studioPlayer) return;
  const owner = project;
  const timeline = studioTimeline();
  const length = studioLength(timeline);
  if (!length) return tell('Füge einer Spur eine Audiodatei hinzu.');
  const ctx = await context();
  await Promise.all(timeline.map((entry) => decode(entry.data)));
  if (studioPlayer || project !== owner) return;
  const position = studioPosition < length ? studioPosition : 0;
  const started = ctx.currentTime + .03;
  const sources = schedule(ctx,studioGain,timeline,started,position);
  const timer = setTimeout(() => {
    studioPlayer = null;
    studioPosition = 0;
    if (studioLoop) playStudio().catch(reportError);
    else tell('Wiedergabe beendet');
  },(length - position + .09) * 1000);
  studioPlayer = {started,position,sources,timer};
  tell('Wiedergabe läuft');
}
function wav(buffer) {
  const channels = buffer.numberOfChannels;
  const bytes = buffer.length * channels * 2;
  const data = new DataView(new ArrayBuffer(44 + bytes));
  const ascii = (offset, value) => [...value].forEach((char,index) => data.setUint8(offset + index,char.charCodeAt(0)));
  ascii(0,'RIFF'); data.setUint32(4,36 + bytes,true); ascii(8,'WAVE'); ascii(12,'fmt ');
  data.setUint32(16,16,true); data.setUint16(20,1,true); data.setUint16(22,channels,true);
  data.setUint32(24,buffer.sampleRate,true); data.setUint32(28,buffer.sampleRate * channels * 2,true);
  data.setUint16(32,channels * 2,true); data.setUint16(34,16,true); ascii(36,'data'); data.setUint32(40,bytes,true);
  const samples = Array.from({length:channels},(_, index) => buffer.getChannelData(index));
  for (let frame = 0; frame < buffer.length; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const value = Math.max(-1,Math.min(1,samples[channel][frame]));
      data.setInt16(44 + (frame * channels + channel) * 2,value < 0 ? value * 32768 : value * 32767,true);
    }
  }
  return new Blob([data],{type:'audio/wav'});
}
async function download(blob,name,saveAs = true) {
  name = name.replace(/[<>:"/\\|?*]/g,'_');
  if (window.chrome?.webview) {
    const encoded = (await audioBytes(blob)).split(',')[1];
    window.chrome.webview.postMessage((saveAs ? 'saveAs:' : 'save:') + name + '\n' + encoded);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[<>:"/\\|?*]/g,'_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}
async function exportAudio(entry) {
  const timeline = entry ? [{...entry.audio,at:0}] : studioTimeline();
  const duration = studioLength(timeline);
  if (!duration) return tell('Es ist kein Audio zum Exportieren vorhanden.');
  await Promise.all(timeline.map((item) => decode(item.data)));
  const rate = 44100;
  const render = new OfflineAudioContext(2,Math.ceil(duration * rate),rate);
  schedule(render,render.destination,timeline,0,0);
  await download(wav(await render.startRendering()),(entry?.name || project.name) + '.wav');
  if (!window.chrome?.webview) tell('WAV exportiert');
}
async function saveProject(saveAs) {
  const blob = new Blob([JSON.stringify(project)],{type:'application/json'});
  const name = project.name.replace(/[<>:"/\\|?*]/g,'_') + '.srs';
  if (window.chrome?.webview) return download(blob,name,saveAs);
  if (window.showSaveFilePicker) {
    if (saveAs || !fileHandle) fileHandle = await showSaveFilePicker({
      suggestedName:name, types:[{description:'SRS-Projekt',accept:{'application/json':['.srs']}}]
    });
    const writer = await fileHandle.createWritable();
    await writer.write(blob);
    await writer.close();
  } else download(blob,name);
  tell('Projekt gespeichert');
}
function setProject(next) {
  pauseStudio();
  studioPosition = 0;
  recording?.recorder.state === 'recording' && recording.recorder.stop();
  for (const id of cardPlayers.keys()) stopCard(id);
  decoded.clear();
  project = next;
  window.chrome?.webview?.postMessage('resetProject');
  undo.length = redo.length = 0;
  selectedCard = next.cards[0]?.id || '';
  selectedTrack = next.tracks[0]?.id || '';
  selectedClip = '';
  fileHandle = undefined;
  tell(next.name);
}
function validateProject(next) {
  const sound = (entry) => entry && typeof entry.data === 'string' && entry.data.startsWith('data:')
    && Number.isFinite(entry.duration) && entry.duration > 0 && Number.isFinite(entry.offset) && entry.offset >= 0
    && Array.isArray(entry.peaks) && entry.peaks.length <= 256 && entry.peaks.every(Number.isFinite);
  const base = (entry) => entry && typeof entry.id === 'string' && typeof entry.name === 'string';
  if (next?.version !== 1 || typeof next.name !== 'string' || !Array.isArray(next.cards) || !Array.isArray(next.tracks)
    || !next.cards.every((entry) => base(entry) && typeof entry.type === 'string' && typeof entry.key === 'string' && (!entry.audio || sound(entry.audio)))
    || !next.tracks.every((entry) => base(entry) && Array.isArray(entry.clips) && entry.clips.every((item) => base(item) && sound(item)))) {
    throw new Error('Diese Datei ist kein gültiges SRS-Projekt.');
  }
}
async function settings() {
  show('Einstellungen','<p>' + tr('Audiogeräte werden geladen …') + '</p>');
  const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []) || [];
  if (!$('dialog').open) return;
  const inputs = [['','Windows-Standard'],...devices.filter((device) => device.kind === 'audioinput' && device.deviceId)
    .map((device,index) => [device.deviceId,device.label || 'Mikrofon ' + (index + 1)])];
  const outputs = [['','Windows-Standard'],...devices.filter((device) => device.kind === 'audiooutput' && device.deviceId && device.deviceId !== 'default')
    .map((device,index) => [device.deviceId,device.label || 'Lautsprecher ' + (index + 1)])];
  $('dialog').close();
  const volume = Math.round(preferences.volume() * 100);
  show('Einstellungen','<h3>' + tr('Allgemein') + '</h3>'
    + choose('language','Sprache',localStorage.srsLanguage || 'de',supportedLanguages)
    + choose('start','Startansicht',localStorage.srsStart || 'studio',[['studio','Studio'],['repeater','Repeater']])
    + '<h3>' + tr('Darstellung') + '</h3>' + choose('theme','Farbschema',localStorage.srsTheme || 'slate',[['slate','Schieferblau'],['graphite','Graphit']])
    + choose('zoom','Oberflächengröße',localStorage.srsZoom || '100',[['90','90 %'],['100','100 %'],['115','115 %'],['130','130 %']])
    + '<h3>' + tr('Audio') + '</h3>' + choose('mic','Aufnahmegerät',localStorage.srsMic || '',inputs)
    + choose('output','Ausgabegerät',preferences.output(),outputs)
    + `<div class="volume-setting"><label for="volume-slider">${tr('Wiedergabelautstärke')}</label><div class="volume-controls">
       <button id="volume-down" type="button" aria-label="${tr('Leiser')}">−</button>
       <input id="volume-slider" name="volume" type="range" min="0" max="100" step="1" value="${volume}">
       <button id="volume-up" type="button" aria-label="${tr('Lauter')}">+</button>
       <output id="volume-value" for="volume-slider">${volume} %</output>
       </div></div>`,
    async ({start,mic,output,volume,theme,zoom,language}) => {
      localStorage.srsStart = start;
      localStorage.srsMic = mic;
      localStorage.srsVolume = volume;
      localStorage.srsTheme = theme;
      localStorage.srsZoom = zoom;
      localStorage.srsLanguage = language;
      preferences.apply();
      if (studioGain) studioGain.gain.value = preferences.volume();
      if (audioContext?.setSinkId) await audioContext.setSinkId(output);
      for (const player of cardPlayers.values()) {
        player.audio.volume = preferences.volume();
        if (player.audio.setSinkId) await player.audio.setSinkId(output);
      }
      localStorage.srsOutput = output;
      tell('Einstellungen gespeichert');
    },'Speichern');
  const slider = $('volume-slider');
  const update = () => { $('volume-value').textContent = slider.value + ' %'; };
  const step = (delta) => {
    slider.value = String(Math.max(0,Math.min(100,Number(slider.value) + delta)));
    update();
  };
  slider.oninput = update;
  $('volume-down').onclick = () => step(-5);
  $('volume-up').onclick = () => step(5);
}
function history(from,to) {
  if (!from.length || recording) return;
  pauseStudio();
  for (const id of cardPlayers.keys()) stopCard(id);
  to.push(JSON.stringify(project));
  project = JSON.parse(from.pop());
  studioPosition = 0;
  render();
}
function importAudio(kind,target) {
  activeImport = {kind,target,project};
  $('audioFile').value = '';
  $('audioFile').click();
}
function removeClip() {
  const row = track();
  const entry = clip();
  if (!entry) return tell('Wähle einen Clip aus.');
  changed(() => {
    row.clips.splice(row.clips.indexOf(entry),1);
    selectedClip = '';
  });
}
function putClip(entry) {
  const row = track();
  if (!row || !entry) return tell('Wähle zuerst eine Spur und kopiere einen Clip.');
  changed(() => {
    const index = row.clips.findIndex((item) => item.id === selectedClip);
    selectedClip = uid();
    row.clips.splice(index < 0 ? row.clips.length : index + 1,0,{...entry,id:selectedClip});
  });
}
function splitClip() {
  const entry = clip();
  if (!entry) return tell('Wähle einen Clip aus.');
  const row = track();
  const index = row.clips.indexOf(entry);
  const start = row.clips.slice(0,index).reduce((sum,item) => sum + item.duration,0);
  const at = studioPlayer ? studioPlayer.position + audioContext.currentTime - studioPlayer.started : studioPosition;
  const cut = at - start;
  if (cut <= 0 || cut >= entry.duration) return tell('Pausiere die Wiedergabe an der Schnittstelle im Clip.');
  changed(() => {
    const split = Math.round(entry.peaks.length * cut / entry.duration);
    const tail = {...entry,id:uid(),offset:entry.offset + cut,duration:entry.duration - cut,peaks:entry.peaks.slice(split)};
    entry.duration = cut;
    entry.peaks = entry.peaks.slice(0,split);
    row.clips.splice(index + 1,0,tail);
  });
}
function cardAction(action,entry) {
  if (!entry) return tell('Wähle zuerst eine Karte aus.');
  if (action === 'cardEdit') return editCard(entry);
  if (action === 'cardSound') {
    const info = entry.audio ? `${tr('Sound vorhanden')} · ${entry.audio.duration.toFixed(1)} s` : tr('Diese Karte enthält noch keinen Sound.');
    return show(tr('Kartensound') + ' · ' + entry.name, '<p>' + escape(info) + '</p>'
      + button('soundRecord','Mikrofon aufnehmen','mic','labeled')
      + button('soundMonitor','Monitor aufnehmen','screen','labeled')
      + button('soundImport','Audiodatei laden …','folder','labeled')
      + (entry.audio ? button('cardPlay:' + entry.id,'Abspielen','play','labeled')
        + button('cardExport:' + entry.id,'Als WAV exportieren','export','labeled') : ''));
  }
  if (action === 'cardPlay' || action === 'cardLoop') return playCard(entry,action === 'cardLoop');
  if (action === 'cardImport') return importAudio('card',entry);
  if (action === 'cardExport') return entry.audio ? exportAudio(entry) : tell('Diese Karte enthält noch keinen Sound.');
  if (action === 'cardDuplicate') return changed(() => {
    selectedCard = uid();
    project.cards.splice(project.cards.indexOf(entry) + 1,0,{...entry,id:selectedCard,name:entry.name + ' (Kopie)',key:''});
  });
  if (action === 'cardDelete' || action === 'removeAudio') {
    const deleting = action === 'cardDelete';
    return show(deleting ? 'Karte löschen' : 'Aufnahme entfernen','<p>' + escape(entry.name) + '</p>',() => changed(() => {
      stopCard(entry.id);
      if (deleting) {
        project.cards.splice(project.cards.indexOf(entry),1);
        selectedCard = '';
      } else delete entry.audio;
    }),deleting ? 'Löschen' : 'Entfernen');
  }
}
const cardActions = new Set(['cardSound','cardEdit','cardPlay','cardLoop','cardImport','cardExport','cardDuplicate','cardDelete','removeAudio']);
const actions = {
  switch: () => { if (recording) return tell('Beende zuerst die Aufnahme.'); mode = mode === 'studio' ? 'repeater' : 'studio'; render(); },
  new: () => show('Projekt erstellen',input('name','Projektname'),({name}) => setProject(newProject(name)),'Erstellen'),
  open: () => { $('projectFile').value = ''; $('projectFile').click(); },
  save: () => saveProject(false),
  saveAs: () => saveProject(true),
  export: () => exportAudio(),
  trackAdd: () => editTrack(),
  trackEdit: (id) => { selectedTrack = id; selectedClip = ''; render(); editTrack(track()); },
  clipImport: (id) => { const row = project.tracks.find((item) => item.id === id) || track(); return row ? importAudio('clip',row) : tell('Lege zuerst eine Spur an.'); },
  clipSelect: (id,clipId) => { selectedTrack = id; selectedClip = clipId; render(); },
  rewind: () => { pauseStudio(); studioPosition = 0; tell('Am Anfang'); },
  studioPlay: playStudio,
  pause: () => { pauseStudio(); tell('Pausiert'); },
  studioLoop: () => { studioLoop = !studioLoop; tell(studioLoop ? 'Wiederholung aktiv' : 'Wiederholung aus'); },
  cardAdd: () => editCard(),
  cardSelect: (id) => { selectedCard = id; render(); },
  record: () => recordCard(),
  monitorRecord: () => recordCard('monitor'),
  mixedRecord: () => recordCard('mixed'),
  soundRecord: () => { $('dialog').close(); return recordCard(); },
  soundMonitor: () => { $('dialog').close(); return recordCard('monitor'); },
  soundImport: () => { $('dialog').close(); return cardAction('cardImport',card()); },
  settings,
  undo: () => history(undo,redo),
  redo: () => history(redo,undo),
  copy: () => { if (clip()) { clipboard = {...clip()}; tell('Clip kopiert'); } },
  cut: () => { if (clip()) { clipboard = {...clip()}; removeClip(); } },
  paste: () => putClip(clipboard),
  duplicateClip: () => putClip(clip()),
  split: splitClip,
  deleteClip: removeClip,
  dialogClose: () => $('dialog').close(),
  github: () => info('GitHub','Für dieses Projekt ist noch kein GitHub-Link hinterlegt.'),
  donate: () => info('Donate','Für dieses Projekt ist noch keine Spendenseite hinterlegt.'),
  helpStudio: () => info('Studio verwenden','Füge mit + eine Spur hinzu und lade über das Plus in der Spur eine Audiodatei. Die Leiste unten steuert Wiedergabe, Wiederholung und Export als WAV.'),
  helpRepeater: () => info('Repeater verwenden','Erstelle mit + eine Karte und wähle sie aus. Klicke zum Starten und Beenden der Aufnahme auf das Mikrofon. Die beiden runden Knöpfe spielen die Karte einzeln oder in einer Schleife ab.'),
  shortcuts: () => info('Tastenkürzel','Strg + S speichert das Projekt. Im Repeater spielt die gewählte Kartentaste den Sound ab. Strg + Kartentaste startet oder beendet die Wiederholung.'),
  about: () => show('Über SRS Studio','<p>SRS Studio v' + appVersion + '</p>')
};
function info(title,message) {
  show(title,'<p>' + escape(tr(message)) + '</p>');
}
function reportError(error) {
  if (error?.name !== 'AbortError') tell(error?.message || 'Die Aktion konnte nicht abgeschlossen werden.');
}
$('projectFile').onchange = async ({target}) => {
  if (!target.files[0]) return;
  try {
    const next = JSON.parse(await target.files[0].text());
    validateProject(next);
    setProject(next);
  } catch (error) { reportError(error); }
};
$('audioFile').onchange = async ({target}) => {
  const file = target.files[0];
  const job = activeImport;
  if (!file || !job) return;
  try {
    const audio = await readAudio(file);
    if (job.project !== project) return;
    if (job.kind === 'card' && project.cards.includes(job.target)) {
      stopCard(job.target.id);
      changed(() => { job.target.audio = audio; });
    } else if (job.kind === 'clip' && project.tracks.includes(job.target)) {
      changed(() => {
        selectedTrack = job.target.id;
        selectedClip = uid();
        job.target.clips.push({...audio,id:selectedClip,name:file.name.replace(/\.[^.]+$/,'')});
      });
    }
  } catch (error) { reportError(error); }
};
document.addEventListener('click',({target}) => {
  const control = target.closest('[data-act]');
  const ownMenu = target.closest('details');
  document.querySelectorAll('details[open]').forEach((detail) => { if (detail !== ownMenu || control) detail.open = false; });
  if (!control) return;
  const [action,id,clipId] = control.dataset.act.split(':');
  if (cardActions.has(action) && id) selectedCard = id;
  if (action === 'cardEdit' && id) render();
  try {
    Promise.resolve(cardActions.has(action) ? cardAction(action,card()) : actions[action]?.(id,clipId)).catch(reportError);
  } catch (error) { reportError(error); }
});
document.addEventListener('keydown',(event) => {
  if (event.repeat || $('dialog').open || event.target.matches('input,textarea,select') || event.altKey || event.metaKey) return;
  if (event.ctrlKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveProject(false).catch(reportError);
    return;
  }
  if (mode !== 'repeater') return;
  const entry = project.cards.find((item) => item.key && item.key === event.key.toUpperCase());
  if (!entry) return;
  event.preventDefault();
  selectedCard = entry.id;
  playCard(entry,event.ctrlKey).catch(reportError);
});
$('logo').innerHTML = '<img src="srs-logo.svg" alt="SRS Studio" width="38" height="38">';
$('app-version').textContent = 'v' + appVersion;
preferences.apply();
window.chrome?.webview?.addEventListener('message',({data}) => tell(String(data)));
if (localStorage.srsStart === 'repeater') mode = 'repeater';
render();
