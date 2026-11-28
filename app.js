const $ = id => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');
const ctx = overlay.getContext('2d');
const timeline = $('timeline');
let swing, objectUrl, mode, camera, recorder, timer, captureToken = 0;
const phases = ['takeaway', 'top', 'impact'];
const time = seconds => seconds.toFixed(2) + ' s';

function clearCamera() {
  captureToken++;
  clearInterval(timer);
  camera?.getTracks().forEach(track => track.stop());
  camera = null;
  $('preview').srcObject = null;
  $('cameraPanel').hidden = true;
  $('start').textContent = 'Start 5-second countdown';
  $('cancel').disabled = false;
  $('countdown').textContent = '';
}

$('camera').onclick = async () => {
  if (camera) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    $('capture').click();
    return;
  }
  const token = ++captureToken;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
    if (token !== captureToken) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    camera = stream;
    $('preview').srcObject = camera;
    $('cameraPanel').hidden = false;
    $('cameraPanel').scrollIntoView({block:'nearest'});
  } catch {
    if (token === captureToken) {
      $('status').textContent = 'Live camera unavailable. Use iPhone camera capture instead.';
      $('capture').click();
    }
  }
};
$('cancel').onclick = clearCamera;
$('start').onclick = () => {
  if (recorder?.state === 'recording') {
    recorder.stop();
    return;
  }
  if (timer) clearInterval(timer);
  let seconds = 5;
  $('start').disabled = true;
  $('countdown').textContent = 'Recording in ' + seconds;
  timer = setInterval(() => {
    if (--seconds > 0) {
      $('countdown').textContent = 'Recording in ' + seconds;
      return;
    }
    clearInterval(timer);
    timer = null;
    $('start').disabled = false;
    try {
      recorder = new MediaRecorder(camera);
      const chunks = [];
      const activeRecorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        clearCamera();
        recorder = null;
        const clip = new Blob(chunks, {type:activeRecorder.mimeType || chunks[0]?.type});
        if (clip.size) newSwing(clip);
        else $('status').textContent = 'The recording was empty. Try recording again.';
      };
      recorder.onerror = () => {
        clearCamera();
        recorder = null;
        $('status').textContent = 'Recording ended early. Try using Import video.';
      };
      recorder.start();
      $('start').textContent = 'Stop recording';
      $('cancel').disabled = true;
      $('countdown').textContent = 'Recording…';
      timer = setTimeout(() => {
        if (activeRecorder.state === 'recording') activeRecorder.stop();
      }, 20000);
    } catch {
      clearCamera();
      $('status').textContent = 'Recording could not start. Try using Import video.';
    }
  }, 1000);
};
$('import').onclick = () => $('file').click();
for (const id of ['capture','file']) {
  $(id).onchange = event => {
    const clip = event.target.files[0];
    if (clip) newSwing(clip);
    event.target.value = '';
  };
}
function newSwing(clip) {
  loadSwing({id:crypto.randomUUID(),date:Date.now(),clip,marks:[],target:null,phases:{}});
}
function loadSwing(record) {
  video.pause();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  swing = record;
  objectUrl = URL.createObjectURL(record.clip);
  video.src = objectUrl;
  $('review').hidden = false;
  $('status').textContent = '';
  $('saveStatus').textContent = '';
  setMode(null);
  sync();
  feedback();
  $('review').scrollIntoView({block:'start'});
}
function sync() {
  const duration = Number.isFinite(video.duration) ? video.duration : video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
  timeline.max = duration;
  timeline.value = video.currentTime;
  $('clock').textContent = time(video.currentTime) + ' / ' + time(duration);
  $('play').textContent = video.paused ? 'Play' : 'Pause';
  $('save').disabled = !video.videoWidth;
  draw();
}
for (const event of ['loadedmetadata','loadeddata','durationchange','progress','timeupdate','seeked','pause','play','ended']) video.addEventListener(event,sync);
video.onerror = () => { $('saveStatus').textContent = 'This video could not be opened. Try an iPhone Camera clip in MOV or MP4 format.'; };
$('play').onclick = () => {
  setMode(null);
  if (!video.paused) video.pause();
  else video.play().catch(() => { $('saveStatus').textContent = 'Playback could not start for this clip.'; });
};
function seek(value) {
  if (!video.videoWidth) return;
  video.pause();
  video.currentTime = Math.max(0, Math.min(Number(timeline.max), value));
}
timeline.oninput = () => seek(Number(timeline.value));
$('back').onclick = () => seek(video.currentTime - 1/30);
$('next').onclick = () => seek(video.currentTime + 1/30);
$('speed').onchange = event => { video.playbackRate = Number(event.target.value); };
video.onloadedmetadata = () => { video.playbackRate = Number($('speed').value); };

function frame() {
  const width = overlay.clientWidth, height = overlay.clientHeight;
  if (!video.videoWidth || !width || !height) return null;
  const scale = Math.min(width/video.videoWidth,height/video.videoHeight);
  const w = scale*video.videoWidth, h = scale*video.videoHeight;
  return {width,height,w,h,x:(width-w)/2,y:(height-h)/2};
}
function draw() {
  const box = frame();
  if (!box) return;
  const scale = Math.min(window.devicePixelRatio || 1, 3);
  overlay.width = Math.round(box.width * scale);
  overlay.height = Math.round(box.height * scale);
  ctx.scale(scale,scale);
  const launch = swing.marks[0];
  function point(mark) {
    return [box.x+mark.x*box.w,box.y+mark.y*box.h];
  }
  function line(points,color,dash) {
    if (points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(...point(points[0]));
    points.slice(1).forEach(mark => ctx.lineTo(...point(mark)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash(dash);
    ctx.stroke();
  }
  if (launch && swing.target) line([launch,swing.target],'#f6f7ee',[4,6]);
  const visible = swing.marks.filter(mark => mark.t <= video.currentTime + .015);
  line(visible,'#d1f87e',[8,5]);
  for (const mark of [...visible, ...swing.target ? [swing.target] : []]) {
    ctx.beginPath();
    ctx.arc(...point(mark),4,0,Math.PI*2);
    ctx.fillStyle = mark === swing.target ? '#fff' : '#d1f87e';
    ctx.fill();
  }
}
new ResizeObserver(draw).observe(overlay);
function setMode(value) {
  mode = value;
  overlay.classList.toggle('marking',Boolean(mode));
  for (const id of ['trace','target']) $(id).setAttribute('aria-pressed',String(mode === id));
  updateTraceInfo();
}
function updateTraceInfo() {
  const count = swing?.marks.length ?? 0;
  $('undo').disabled = !count;
  const prompt = mode === 'trace' ? ' Tap the visible ball.' : mode === 'target' ? ' Tap a point on the intended target line ahead of the ball.' : '';
  $('traceInfo').textContent = count + (count === 1 ? ' ball mark.' : ' ball marks.') + prompt;
}
for (const id of ['trace','target']) $(id).onclick = () => {
  video.pause();
  setMode(mode === id ? null : id);
};
overlay.onclick = event => {
  const box = frame();
  if (!box || !mode) return;
  const rect = overlay.getBoundingClientRect();
  const x = (event.clientX-rect.left-box.x)/box.w, y = (event.clientY-rect.top-box.y)/box.h;
  if (x < 0 || y < 0 || x > 1 || y > 1) return;
  const mark = {x,y,t:video.currentTime};
  if (mode === 'target') {
    swing.target = mark;
    setMode(null);
  } else {
    const existing = swing.marks.findIndex(item => Math.abs(item.t-mark.t) < .008);
    if (existing >= 0) swing.marks.splice(existing,1);
    swing.marks.push(mark);
    swing.marks.sort((a,b) => a.t-b.t);
  }
  changed();
};
$('undo').onclick = () => { swing.marks.pop(); changed(); };
$('phases').onclick = event => {
  const phase = event.target.dataset.phase;
  if (!phase || !video.videoWidth) return;
  video.pause();
  swing.phases[phase] = video.currentTime;
  changed();
};
function changed() {
  $('saveStatus').textContent = '';
  updateTraceInfo();
  draw();
  feedback();
}
function feedback() {
  const output = $('feedback');
  output.replaceChildren();
  function report(title, body) {
    const p = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = title + ' ';
    p.append(label,body);
    output.append(p);
  }
  const timestamps = phases.map(phase => swing.phases[phase]);
  for (const button of $('phases').children) {
    const phase = button.dataset.phase;
    button.textContent = 'Set ' + phase + (swing.phases[phase] == null ? '' : ' · ' + time(swing.phases[phase]));
  }
  if (timestamps.every(Number.isFinite)) {
    const [takeaway,top,impact] = timestamps;
    if (top <= takeaway || impact <= top) report('Check your markers.', 'Mark takeaway first, then the top, then impact.');
    else {
      const back = top-takeaway, down = impact-top, ratio = back/down;
      report('Tempo', time(back) + ' back · ' + time(down) + ' down · ' + ratio.toFixed(1) + ':1.');
      if (ratio >= 2.5 && ratio <= 3.5) {
        report('What worked', 'Your backswing-to-downswing timing was near the common 3:1 full-swing reference.');
        report('Next swing', 'Try repeating that rhythm and compare the two clips.');
      } else if (ratio > 3.5) report('Next swing', 'Your downswing was quick relative to your backswing. Rehearse at half speed and give the transition a smoother start.');
      else report('Next swing', 'Your backswing was short in time relative to your downswing. Try a slightly more deliberate takeaway on a full swing.');
    }
  }
  const [launch,first] = swing.marks;
  if (launch && first && swing.target) {
    const dx = swing.target.x-launch.x, dy = swing.target.y-launch.y;
    if (Math.abs(dy) > .04 && (first.y-launch.y)*dy > 0) {
      const offset = first.x-launch.x-(first.y-launch.y)*dx/dy;
      const direction = Math.abs(offset) < .018 ? 'near' : offset < 0 ? 'left of' : 'right of';
      report('Start direction', 'Your first flight mark is ' + direction + ' the target line in this camera view.');
    }
  }
}
const database = new Promise((resolve,reject) => {
  const request = indexedDB.open('on-a-rope',1);
  request.onupgradeneeded = () => request.result.createObjectStore('swings',{keyPath:'id'});
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function storage(mode, action) {
  const db = await database;
  return new Promise((resolve,reject) => {
    const tx = db.transaction('swings',mode);
    const request = action(tx.objectStore('swings'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
$('save').onclick = async () => {
  const active = swing;
  $('save').disabled = true;
  try {
    await storage('readwrite', store => store.put(active));
    if (swing === active) $('saveStatus').textContent = 'Saved on this device.';
    await library();
  } catch {
    if (swing === active) $('saveStatus').textContent = 'Could not save this clip. Check available storage.';
  } finally {
    sync();
  }
};
async function library() {
  const list = $('library');
  try {
    const records = await storage('readonly', store => store.getAll());
    list.replaceChildren();
    $('empty').textContent = records.length ? 'Stored on this device.' : 'Your saved clips stay on this device.';
    for (const record of records.sort((a,b) => b.date-a.date)) {
      const item = document.createElement('div');
      item.className = 'libraryItem';
      const open = document.createElement('button');
      open.textContent = new Date(record.date).toLocaleString();
      open.onclick = () => loadSwing(structuredClone(record));
      item.append(open);
      list.append(item);
    }
  } catch {
    $('empty').textContent = 'Local storage is unavailable in this browser.';
  }
}
library();
navigator.serviceWorker?.register('./sw.js').catch(() => {});
