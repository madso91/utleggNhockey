
/* ---------- Elements ---------- */
const utleggContainer = document.getElementById('utleggContainer');
const leggTilUtleggBtn = document.getElementById('leggTilUtleggBtn');
const totalSumEl = document.getElementById('totalSum');
const lastNedPdfBtn = document.getElementById('lastNedPdfBtn');

/* DOB auto-hop */
const dd = document.getElementById('dob-dag');
const mm = document.getElementById('dob-maned');
const yyyy = document.getElementById('dob-ar');
[dd, mm].forEach((el, idx) => el.addEventListener('input', () => {
  const maxLen = el.getAttribute('maxlength')|0;
  if (el.value.length >= maxLen) (idx===0? mm: yyyy).focus();
}));
function getDobISO() {
  const d = dd.value.padStart(2,'0');
  const m = mm.value.padStart(2,'0');
  const y = yyyy.value;
  return y && m && d ? `${y}-${m}-${d}` : '';
}

/* SUM */
function updateTotal() {
  let sum = 0;
  utleggContainer.querySelectorAll('.utleggItem input[name="belop"]').forEach(inp => { sum += parseFloat(inp.value) || 0; });
  totalSumEl.textContent = sum.toFixed(2);
}

/* OCR markers */
function markManual(el) { el.dataset.manual='1'; el.classList.remove('ocr-hit'); el.classList.add('ocr-manual'); }
function markOCR(el)    { el.dataset.manual = el.dataset.manual==='1' ? '1' : '0'; el.classList.remove('ocr-manual'); el.classList.add('ocr-hit'); }

/* ---------- Camera Modal ---------- */
const cameraModal = document.getElementById('cameraModal');
const videoEl = document.getElementById('cameraVideo');
const cameraCanvas = document.getElementById('cameraCanvas');
const snapBtn = document.getElementById('snapBtn');
const closeCameraBtn = document.getElementById('closeCameraBtn');
let mediaStream = null, currentItem = null;

async function openCameraForItem(item) {
  currentItem = item;
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio:false });
    videoEl.srcObject = mediaStream;
    cameraModal.classList.add('show'); cameraModal.setAttribute('aria-hidden','false');
  } catch (e) { alert('Kunne ikke åpne kamera. Sjekk nettlesertillatelser eller prøv en annen nettleser.'); }
}
function closeCamera() {
  if (mediaStream) { mediaStream.getTracks().forEach(t=>t.stop()); mediaStream=null; }
  videoEl.srcObject = null;
  cameraModal.classList.remove('show'); cameraModal.setAttribute('aria-hidden','true');
}
closeCameraBtn.addEventListener('click', closeCamera);
snapBtn.addEventListener('click', () => {
  if (!mediaStream || !currentItem) return;
  const w = videoEl.videoWidth || 1600, h = videoEl.videoHeight || 1200;
  cameraCanvas.width = w; cameraCanvas.height = h;
  cameraCanvas.getContext('2d').drawImage(videoEl, 0, 0, w, h);
  const dataUrl = cameraCanvas.toDataURL('image/jpeg', 0.95);
  applyPreviewToItem(currentItem, dataUrl, true);
  closeCamera();
});

/* ---------- Crop Modal ---------- */
const cropModal = document.getElementById('cropModal');
const cropCanvas = document.getElementById('cropCanvas');
const cropApply = document.getElementById('cropApply');
const cropCancel = document.getElementById('cropCancel');
let cropCtx, cropImg, cropRect=null, cropScale=1, cropStart=null, cropTargetItem=null;

function openCropForItem(item, dataUrl) {
  cropTargetItem = item;
  cropImg = new Image();
  cropImg.onload = () => {
    cropCanvas.width = Math.min(1400, cropImg.width);
    const s = cropCanvas.width / cropImg.width;
    cropCanvas.height = Math.round(cropImg.height * s);
    cropScale = s;
    cropCtx = cropCanvas.getContext('2d');
    drawCrop();
  };
  cropImg.src = dataUrl;
  cropRect = null;
  cropModal.classList.add('show'); cropModal.setAttribute('aria-hidden','false');
}
function closeCrop() { cropModal.classList.remove('show'); cropModal.setAttribute('aria-hidden','true'); }
cropCancel.addEventListener('click', closeCrop);
cropCanvas.addEventListener('mousedown', (e)=>{ cropStart = getPos(e); cropRect={x:cropStart.x,y:cropStart.y,w:0,h:0}; drawCrop(); });
cropCanvas.addEventListener('mousemove', (e)=>{ if(!cropStart) return; const p=getPos(e); cropRect.w=p.x-cropStart.x; cropRect.h=p.y-cropStart.y; drawCrop(); });
window.addEventListener('mouseup', ()=>{ cropStart=null; });
function getPos(e) { const r=cropCanvas.getBoundingClientRect(); return { x: e.clientX-r.left, y: e.clientY-r.top }; }
function drawCrop() {
  cropCtx.fillStyle='#000'; cropCtx.fillRect(0,0,cropCanvas.width,cropCanvas.height);
  cropCtx.drawImage(cropImg, 0, 0, cropImg.width*cropScale, cropImg.height*cropScale);
  if (cropRect) { cropCtx.strokeStyle='gold'; cropCtx.lineWidth=2; cropCtx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h); }
}
cropApply.addEventListener('click', ()=>{
  if (!cropRect) { closeCrop(); return; }
  const sx = Math.max(0, Math.min(cropImg.width, cropRect.x / cropScale));
  const sy = Math.max(0, Math.min(cropImg.height, cropRect.y / cropScale));
  const sw = Math.max(1, Math.min(cropImg.width - sx, Math.abs(cropRect.w) / cropScale));
  const sh = Math.max(1, Math.min(cropImg.height - sy, Math.abs(cropRect.h) / cropScale));
  const c = document.createElement('canvas'); c.width = Math.round(sw); c.height = Math.round(sh);
  c.getContext('2d').drawImage(cropImg, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/png');
  applyPreviewToItem(cropTargetItem, out, false);
  closeCrop();
});

/* ---------- Preprocess for OCR ---------- */
async function preprocessStrong(dataUrl) {
  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 2000;
      const scale = img.width > maxW ? (maxW / img.width) : 1;
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement('canvas'); c.width=w; c.height=h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      let id = ctx.getImageData(0,0,w,h);
      let d = id.data;

      // grayscale
      for (let i=0;i<d.length;i+=4) {
        const g = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
        d[i]=d[i+1]=d[i+2]=g;
      }

      // local mean via box blur
      function boxBlur(src, dst, w, h, r) {
        const rs = Math.floor(r);
        const tmp = new Uint32Array(w*h);
        for (let y=0;y<h;y++) {
          let acc=0;
          for (let x=-rs;x<=rs;x++) acc += src[y*w + Math.max(0, Math.min(w-1,x))];
          for (let x=0;x<w;x++) {
            tmp[y*w+x] = acc / (rs*2+1);
            const x1 = x-rs, x2 = x+rs+1;
            acc += src[y*w + Math.min(w-1, Math.max(0,x2))] - src[y*w + Math.max(0, Math.min(w-1,x1))];
          }
        }
        for (let x=0;x<w;x++) {
          let acc=0;
          for (let y=-rs;y<=rs;y++) acc += tmp[Math.max(0, Math.min(h-1,y))*w + x];
          for (let y=0;y<h;y++) {
            dst[y*w+x] = acc / (rs*2+1);
            const y1 = y-rs, y2 = y+rs+1;
            acc += tmp[Math.min(h-1, Math.max(0,y2))*w + x] - tmp[Math.max(0, Math.min(h-1,y1))*w + x];
          }
        }
      }
      const gray = new Uint8ClampedArray(w*h);
      for (let i=0,p=0;i<d.length;i+=4, p++) gray[p]=d[i];
      const mean = new Uint8ClampedArray(w*h);
      boxBlur(gray, mean, w, h, 5);

      // adaptive threshold + slight unsharp
      for (let p=0;p<gray.length;p++) {
        const T = Math.max(100, mean[p]-8);
        const v = gray[p] > T ? 255 : 0;
        d[p*4]=d[p*4+1]=d[p*4+2]=v;
      }
      for (let p=0;p<gray.length;p++) {
        const v = d[p*4];
        const us = Math.min(255, Math.max(0, v*1.1));
        d[p*4]=d[p*4+1]=d[p*4+2]=us;
      }

      ctx.putImageData(id,0,0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/* ---------- OCR multi-pass ---------- */
async function multiRecognize(dataUrl) {
  const tries = [
    ['nor+eng', { tessedit_pageseg_mode: 6 }],
    ['nor+eng', { tessedit_pageseg_mode: 4 }],
    ['eng',     { tessedit_pageseg_mode: 6 }]
  ];
  for (const [lang, cfg] of tries) {
    try {
      const r = await Tesseract.recognize(dataUrl, lang, cfg);
      const t = r?.data?.text || '';
      if (t && t.trim().length > 8) return t;
    } catch(_) { /* continue */ }
  }
  return '';
}

/* ---------- Parsing helpers ---------- */
const MONTHS_NO = {
  'jan':'01','januar':'01','feb':'02','februar':'02','mar':'03','mars':'03','apr':'04','april':'04',
  'mai':'05','jun':'06','juni':'06','jul':'07','juli':'07','aug':'08','august':'08','sep':'09','sept':'09','september':'09',
  'okt':'10','oktober':'10','nov':'11','november':'11','des':'12','desember':'12'
};

function normalizeAmount(str) {
  if (!str) return null;
  let s = str.replace(/\s/g,'');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g,'').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  s = s.replace(/[^0-9.\-]/g,'');
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

function extractAmountsWithContext(text) {
  const lines = text.split(/\r?\n/);
  const scored = [];
  for (let i=0;i<lines.length;i++) {
    const line = lines[i];
    const re = /(?:NOK|KR|KR\.|KR:|K R|SUM|TOTAL|BEL[ØO]P|TO PAY|AMOUNT|TOTALT)?[\s:]*([0-9]{1,3}(?:[\.,\s][0-9]{3})*(?:[\.,][0-9]{2})|[0-9]+[\.,][0-9]{2})/gim;
    let m; const vals=[];
    while ((m=re.exec(line))!==null) { const n = normalizeAmount(m[1]||m[0]); if (n!==null) vals.push(n); }
    if (vals.length) {
      const hasKey = /(TOTAL|SUM|BEL[ØO]P|KR|TO PAY|AMOUNT|TOTALT)/i.test(line) ? 10 : 0;
      const nearBottom = Math.max(0, (lines.length - i) / lines.length) * 5;
      const score = hasKey + nearBottom + Math.max(...vals)/100000;
      scored.push([score, Math.max(...vals)]);
    }
  }
  if (!scored.length) return null;
  scored.sort((a,b)=>b[0]-a[0]);
  return scored[0][1];
}

function pickBestDate(text) {
  const rx1 = /(\d{1,2})[\.\/-](\d{1,2})[\.\/-](\d{2,4})/;
  const m1 = text.match(rx1);
  if (m1) { let [_, d, mo, y]=m1; d=d.padStart(2,'0'); mo=mo.padStart(2,'0'); if (y.length===2) y='20'+y; return `${y}-${mo}-${d}`; }
  const rx2 = /(\d{4})[\.\/-](\d{1,2})[\.\/-](\d{1,2})/;
  const m2 = text.match(rx2);
  if (m2) { const y=m2[1], mo=m2[2].padStart(2,'0'), d=m2[3].padStart(2,'0'); return `${y}-${mo}-${d}`; }
  const rx3 = new RegExp('(\\\d{1,2})[\\.\\s]+(jan|januar|feb|februar|mar|mars|apr|april|mai|jun|juni|jul|juli|aug|august|sep|sept|september|okt|oktober|nov|november|des|desember)[\\s,]+(\\d{4})','i');
  const m3 = text.match(rx3);
  if (m3) { const d=m3[1].padStart(2,'0'); const mo=MONTHS_NO[m3[2].toLowerCase()]||'01'; const y=m3[3]; return `${y}-${mo}-${d}`; }
  return null;
}

/* ---------- UI per utlegg ---------- */
function applyPreviewToItem(item, dataUrl, fromCamera=false) {
  const preview = item.querySelector('.preview');
  preview.src = dataUrl; preview.style.display='block';
  item.querySelector('input[name="bildeDataUrl"]').value = dataUrl;
  if (!fromCamera) { const fi=item.querySelector('input[name="bilde"]'); if (fi) fi.value=''; }
}

function makeUtleggItem() {
  const wrap = document.createElement('div');
  wrap.className = 'utleggItem';
  wrap.innerHTML = `
    <div class="row cols-3">
      <div>
        <label>Formål</label>
        <input type="text" name="formal" required placeholder="F.eks. bussbilletter"/>
      </div>
      <div>
        <label>Beløp (kr)</label>
        <input type="number" name="belop" min="0" step="0.01" required placeholder="0,00"/>
      </div>
      <div>
        <label>Dato for utlegg</label>
        <input type="date" name="datoUtlegg" value="2025-08-15" required/>
      </div>
    </div>
    <div class="row cols-2">
      <div class="pickerWrap">
        <!-- hidden inputs -->
        <input type="file" class="hiddenFileInput" name="bilde" accept="image/*"/>
        <input type="file" class="hiddenFileInput" name="bildeAny" accept="image/*,.pdf"/>
        <input type="hidden" name="bildeDataUrl"/>
        <button type="button" class="comboBtn">📎 Legg til bilag</button>
        <div class="pickerMenu">
          <button type="button" class="optCamera">📷 Ta bilde</button>
          <button type="button" class="optGallery">🖼 Velg fra bilder</button>
          <button type="button" class="optFile">📂 Last opp fil</button>
          <div class="hint">PDF støttes ikke for skanning – bruk bilde for OCR.</div>
        </div>
        <img class="preview" alt="Forhåndsvisning" style="display:none"/>
        <div class="actions">
          <button type="button" class="enhanceBtn">✨ Forbedre</button>
          <button type="button" class="cropBtn">✂️ Beskjær</button>
          <button type="button" class="rotateBtn">↻ Roter</button>
          <button type="button" class="ocrBtn">🔍 Skann</button>
          <button type="button" class="removeBtn">🗑️ Slett</button>
        </div>
        <p class="ocr-note"></p>
      </div>
    </div>
  `;
  const belopEl = wrap.querySelector('input[name="belop"]');
  const datoEl  = wrap.querySelector('input[name="datoUtlegg"]');
  belopEl.addEventListener('input', () => { updateTotal(); markManual(belopEl); });
  datoEl .addEventListener('input', () => markManual(datoEl));

  // Unified picker logic
  const pickerWrap = wrap.querySelector('.pickerWrap');
  const menu = wrap.querySelector('.pickerMenu');
  const comboBtn = wrap.querySelector('.comboBtn');
  const imgInput = wrap.querySelector('input[name="bilde"]');
  const anyInput = wrap.querySelector('input[name="bildeAny"]');
  comboBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.toggle('show');
  });
  document.addEventListener('click', () => menu.classList.remove('show'));
  menu.addEventListener('click', (e) => e.stopPropagation());

  menu.querySelector('.optCamera').addEventListener('click', () => { menu.classList.remove('show'); openCameraForItem(wrap); });
  menu.querySelector('.optGallery').addEventListener('click', () => { menu.classList.remove('show'); imgInput.click(); });
  menu.querySelector('.optFile').addEventListener('click', () => { menu.classList.remove('show'); anyInput.click(); });

  const preview = wrap.querySelector('.preview');
  function handleFileInput(file) {
    if (!file) { preview.style.display='none'; preview.src=''; return; }
    if (/pdf$/i.test(file.name)) { alert('PDF forhåndsvises ikke her. Konverter til bilde for OCR.'); return; }
    const reader = new FileReader();
    reader.onload = () => applyPreviewToItem(wrap, reader.result, false);
    reader.readAsDataURL(file);
  }
  imgInput.addEventListener('change', () => handleFileInput(imgInput.files[0]));
  anyInput.addEventListener('change', () => handleFileInput(anyInput.files[0]));

  // Enhance / Rotate / Crop / OCR
  wrap.querySelector('.enhanceBtn').addEventListener('click', async () => {
    const dataUrl = wrap.querySelector('input[name="bildeDataUrl"]').value || preview.src;
    if (!dataUrl) return alert('Ingen kvittering valgt.');
    const out = await preprocessStrong(dataUrl);
    applyPreviewToItem(wrap, out, false);
  });

  wrap.querySelector('.rotateBtn').addEventListener('click', async () => {
    const dataUrl = wrap.querySelector('input[name="bildeDataUrl"]').value || preview.src;
    if (!dataUrl) return alert('Ingen kvittering valgt.');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.height; c.height = img.width;
      const cx = c.getContext('2d');
      cx.translate(c.width/2, c.height/2);
      cx.rotate(Math.PI/2);
      cx.drawImage(img, -img.width/2, -img.height/2);
      applyPreviewToItem(wrap, c.toDataURL('image/png'), false);
    };
    img.src = dataUrl;
  });

  wrap.querySelector('.cropBtn').addEventListener('click', () => {
    const dataUrl = wrap.querySelector('input[name="bildeDataUrl"]').value || preview.src;
    if (!dataUrl) return alert('Ingen kvittering valgt.');
    openCropForItem(wrap, dataUrl);
  });

  wrap.querySelector('.ocrBtn').addEventListener('click', () => runOCRForItem(wrap));
  wrap.querySelector('.removeBtn').addEventListener('click', () => { wrap.remove(); updateTotal(); });

  return wrap;
}

function ensureFirst() { if (!utleggContainer.querySelector('.utleggItem')) utleggContainer.appendChild(makeUtleggItem()); }
leggTilUtleggBtn.addEventListener('click', () => utleggContainer.appendChild(makeUtleggItem()));
ensureFirst();
updateTotal();

/* ---------- OCR Runner ---------- */
async function runOCRForItem(item) {
  const note = item.querySelector('.ocr-note');
  note.textContent = 'Forbehandler…';

  let dataUrl = item.querySelector('input[name="bildeDataUrl"]').value;
  const file = item.querySelector('input[name="bilde"]').files[0] || item.querySelector('input[name="bildeAny"]').files[0];
  if (!dataUrl && file && !/pdf$/i.test(file.name)) {
    dataUrl = await new Promise((res, rej) => { const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file); });
  }
  if (!dataUrl) { note.textContent = 'Ingen bildefil valgt.'; return; }

  const processed = await preprocessStrong(dataUrl);
  note.textContent = 'Leser tekst…';
  let text = await multiRecognize(processed);
  if (!text) text = await multiRecognize(dataUrl);
  if (!text) { note.textContent = 'Fant ingen lesbar tekst.'; return; }

  const foundDate = pickBestDate(text);
  const foundAmount = extractAmountsWithContext(text);

  const belopEl = item.querySelector('input[name="belop"]');
  const datoEl  = item.querySelector('input[name="datoUtlegg"]');
  if (foundAmount !== null && belopEl.dataset.manual !== '1') { belopEl.value = foundAmount.toFixed(2); updateTotal(); markOCR(belopEl); }
  if (foundDate && datoEl.dataset.manual !== '1') { datoEl.value = foundDate; markOCR(datoEl); }

  if (!foundDate && foundAmount===null) note.textContent='Skanning ferdig, men fant ikke dato eller total.';
  else note.textContent = `Skanning ferdig. ${foundDate? 'Dato: '+foundDate+' ' : ''}${foundAmount!==null? 'Beløp: '+foundAmount.toFixed(2): ''}`;
}

/* ---------- Signature (HiDPI) ---------- */
(function setupSignature() {
  const canvas = document.getElementById('signatureCanvas');
  const ctx = canvas.getContext('2d');
  let drawing=false, last=null;

  function resizeForDPR() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(600, Math.floor(rect.width * dpr));
    canvas.height = Math.max(220, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#000';
  }
  if (!canvas.style.width) canvas.style.width='100%';
  if (!canvas.style.height) canvas.style.height='220px';
  resizeForDPR();
  window.addEventListener('resize', () => {
    const data = canvas.toDataURL();
    resizeForDPR();
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, canvas.width/(window.devicePixelRatio||1), canvas.height/(window.devicePixelRatio||1));
    img.src = data;
  });

  function pos(e) { const r=canvas.getBoundingClientRect(); const x=(e.touches? e.touches[0].clientX:e.clientX)-r.left; const y=(e.touches? e.touches[0].clientY:e.clientY)-r.top; return {x,y}; }
  function draw(p){ if(!last) last=p; ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke(); last=p; }
  canvas.addEventListener('mousedown', e=>{drawing=true; last=pos(e);});
  canvas.addEventListener('mousemove', e=>{ if(drawing) draw(pos(e)); });
  window.addEventListener('mouseup', ()=>{drawing=false; last=null;});
  canvas.addEventListener('touchstart', e=>{drawing=true; last=pos(e);}, {passive:false});
  canvas.addEventListener('touchmove', e=>{ if(drawing) { e.preventDefault(); draw(pos(e)); } }, {passive:false});
  canvas.addEventListener('touchend', ()=>{drawing=false; last=null;});
  document.getElementById('clearSignature').addEventListener('click', ()=>{ ctx.clearRect(0,0,canvas.width,canvas.height); });
})();

/* ---------- PDF ---------- */
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function addScaledImageToPDF(doc, dataUrl, x, y, maxW, maxH) {
  return new Promise((resolve, reject) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const w = img.width, h = img.height;
      const scale = Math.min(maxW / w, maxH / h);
      const drawW = Math.max(1, w * scale);
      const drawH = Math.max(1, h * scale);
      try { doc.addImage(dataUrl, 'JPEG', x, y, drawW, drawH); resolve({ w: drawW, h: drawH }); }
      catch (err) { reject(err); }
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

async function generatePDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  try {
    const resp = await fetch('nidaros-logo.png');
    if (resp.ok) {
      const blob = await resp.blob();
      const reader = new FileReader();
      const logoData = await new Promise((res, rej)=>{ reader.onload=()=>res(reader.result); reader.onerror=rej; reader.readAsDataURL(blob); });
      doc.addImage(logoData, 'PNG', 10, 10, 40, 40);
    }
  } catch {};

  let y = 20;
  doc.setFontSize(18);
  doc.text('Utleggsskjema - Nidaros Hockey', 60, y); y += 10;
  doc.setFontSize(14);
  doc.text('Emne: ' + (document.getElementById('emne').value || ''), 60, y); y += 20;
  doc.setFontSize(12);
  const fields = [
    ['Navn', document.getElementById('navn').value],
    ['Fødselsdato', getDobISO()],
    ['Adresse', document.getElementById('adresse').value],
    ['Telefon', document.getElementById('telefon').value],
    ['Kontonummer', document.getElementById('kontonummer').value],
  ];
  fields.forEach(([label, val]) => { doc.text(`${label}: ${val}`, 10, y); y += 7; });

  updateTotal();
  doc.text(`Total: ${totalSumEl.textContent} kr`, 10, y); y += 10;

  const items = [...utleggContainer.querySelectorAll('.utleggItem')];
  for (let i=0; i<items.length; i++) {
    const item = items[i];
    const formal = item.querySelector('input[name="formal"]').value;
    const belop = item.querySelector('input[name="belop"]').value;
    const dato = item.querySelector('input[name="datoUtlegg"]').value;
    const file = item.querySelector('input[name="bilde"]').files[0] || item.querySelector('input[name="bildeAny"]').files[0];
    const camDataUrl = item.querySelector('input[name="bildeDataUrl"]').value;

    doc.addPage();
    let uy = 20;
    doc.setFontSize(14); doc.text(`Utlegg ${i + 1}`, 10, uy); uy += 10;
    doc.setFontSize(12);
    doc.text(`Formål: ${formal}`, 10, uy); uy += 7;
    doc.text(`Beløp: ${belop} kr`, 10, uy); uy += 7;
    doc.text(`Dato: ${dato}`, 10, uy); uy += 10;

    let dataUrl = camDataUrl || null;
    if (!dataUrl && file && !/pdf$/i.test(file?.name||'')) dataUrl = await readFileAsDataURL(file);
    if (dataUrl) await addScaledImageToPDF(doc, dataUrl, 10, uy, 180, 160);
  }

  doc.addPage();
  doc.setFontSize(16);
  doc.text('Signatur', 10, 20);
  const signData = document.getElementById('signatureCanvas').toDataURL('image/png');
  try { doc.addImage(signData, 'PNG', 10, 30, 100, 40); } catch {};

  doc.setFontSize(11);
  doc.text('Dokumentet må sendes til leder@nidaroshockey.no', 10, 290);

  const emne = (document.getElementById('emne').value || 'utlegg').replace(/[^a-zA-Z0-9_\-]+/g,'_');
  doc.save(`${emne}.pdf`);
}

lastNedPdfBtn.addEventListener('click', async () => {
  const requiredIds = ['navn','adresse','telefon','kontonummer','emne'];
  for (const id of requiredIds) {
    const el = document.getElementById(id);
    if (!el.value) { el.focus(); alert('Vennligst fyll ut alle feltene før du lager PDF.'); return; }
  }
  if (!dd.value || !mm.value || !yyyy.value) { alert('Fyll inn fødselsdato (DD.MM.YYYY).'); return; }
  if (!utleggContainer.querySelector('.utleggItem')) { alert('Legg til minst ett utlegg.'); return; }
  await generatePDF();
});
