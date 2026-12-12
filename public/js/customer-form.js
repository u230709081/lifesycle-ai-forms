async function renderCustomer(id){
 let form;
 try{
  form=await api((location.protocol==='file:'||previewMode?'/api/forms/':'/api/public/forms/')+id);
 }catch{
  app.innerHTML='<div class="client-shell panel"><h2>Form bulunamadı</h2><p>Bağlantı geçersiz olabilir.</p></div>';
  return;
 }
 let knownData={...(form.knownData||{})},knownProfile={...(form.knownProfile||{})};
 let saved={};
 if(!previewMode){try{localStorage.removeItem('formika-'+id)}catch{}try{saved=JSON.parse(sessionStorage.getItem('formika-'+id)||'{}')}catch{saved={}}}
 let draftAnswers={...knownData,...(saved.answers||{})};
 let review={},description=saved.description||'',showCompleted=false,showKnownEdit=false,activeMultiKey=null,currentSectionTitle='',submitted=false,mediaRecorder=null,mediaStream=null,recordingTimeout=null,pendingTranscript='',pendingTranscriptSource='',processingUpload=false;
 knownData={...knownData,...(saved.knownData||{})};
 knownProfile={...(saved.knownProfile||{})};
 if(knownProfile.propertyAddress&&!knownData.address)knownData.address=knownProfile.propertyAddress;
 for(const section of form.sections||[])for(const question of section.questions||[])if(hasAnswer(draftAnswers[question.key]))draftAnswers[question.key]=normalizeAnswer(question,draftAnswers[question.key]);
 knownProfile.contactName=normalizeName(knownProfile.contactName||'');
 function answerState(){return {...knownData,...(saved.answers||{}),...draftAnswers}}
 function activeList(){const answers=answerState();return form.sections.flatMap(section=>(section.questions||[]).filter(question=>isQuestionVisible(question,answers)).map(question=>({...question,section:section.title})))}
 function saveLocal(){if(previewMode||submitted)return;saved={...saved,description,answers:{...(saved.answers||{}),...draftAnswers},knownData,knownProfile};try{sessionStorage.setItem('formika-'+id,JSON.stringify(saved))}catch{}}
 window.formikaSuggest=async(text,source='description',sourceLabel='')=>{
  if(!text?.trim()){toast('Önce kısa bir açıklama yazın.');return}
  let suggestions=[];
  try{
   if(ai){const response=await api('/api/suggest',{method:'POST',body:JSON.stringify({description:text,form})});suggestions=response.result?.answers||[]}
   else suggestions=localSuggest(text,form);
   const byKey=new Map(activeList().map(question=>[question.key,question]));
   for(const item of suggestions){const question=byKey.get(item.key);if(!question||hasAnswer(answerState()[item.key])||!hasAnswer(item.value)||item.confidence==='low')continue;review[item.key]={...item,value:normalizeAnswer(question,item.value),source,sourceLabel:sourceLabel||'Açıklama'}}
   if(!Object.keys(review).length){toast('Güvenilir biçimde eşleşen yeni bir yanıt bulamadım.');return}
   showCompleted=false;const first=activeList().find(question=>review[question.key]);if(first)currentSectionTitle=first.section;draw();toast(`${Object.keys(review).length} yanıt önerisi bulundu; onayınızı bekliyor.`)
  }catch(error){toast('Yanıt önerileri alınamadı: '+error.message)}
 };
  async function transcribeAudioFile(file){
   if(!audioAI){toast('Ses çözümleme için sunucuda GEMINI_API_KEY tanımlanmalı.');return}
   try{
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error||Error('Ses dosyası okunamadı.'));reader.readAsDataURL(file)});
    const mediaType=file.type||'audio/wav',transcription=await api('/api/transcribe',{method:'POST',body:JSON.stringify({data,filename:file.name,mediaType})});
    if(!transcription.text?.trim()){toast('Ses kaydında çözümlenecek konuşma bulunamadı.');return}
    pendingTranscript=transcription.text.trim();pendingTranscriptSource=file.name;draw();toast('Ses yazıya çevrildi. Metni kontrol edip yanıt önerilerini isteyebilirsiniz.');
   }catch(error){toast('Ses çözümlenemedi: '+error.message)}
  }
  async function recordingToWav(blob){
   const AudioContextType=window.AudioContext||window.webkitAudioContext;if(!AudioContextType)throw Error('Bu tarayıcıdaki ses kaydı WAV biçimine dönüştürülemiyor.');
   const context=new AudioContextType();
   try{
    const audio=await context.decodeAudioData(await blob.arrayBuffer()),sampleRate=16000,frameCount=Math.ceil(audio.length*sampleRate/audio.sampleRate),dataBytes=frameCount*2,buffer=new ArrayBuffer(44+dataBytes),view=new DataView(buffer);
    const write=(offset,value)=>{for(let index=0;index<value.length;index++)view.setUint8(offset+index,value.charCodeAt(index))};
    write(0,'RIFF');view.setUint32(4,36+dataBytes,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,dataBytes,true);
    for(let index=0;index<frameCount;index++){const position=index*audio.sampleRate/sampleRate,left=Math.floor(position),right=Math.min(left+1,audio.length-1),fraction=position-left;let sample=0;for(let channel=0;channel<audio.numberOfChannels;channel++){const samples=audio.getChannelData(channel);sample+=(samples[left]*(1-fraction)+samples[right]*fraction)/audio.numberOfChannels}view.setInt16(44+index*2,Math.max(-1,Math.min(1,sample))*(sample<0?32768:32767),true)}
    return new File([buffer],'ses-kaydi.wav',{type:'audio/wav'});
   }finally{await context.close()}
  }
  async function processFiles(files){
   processingUpload=true;draw();
   try{
    for(const file of files){
     if(file.type.startsWith('audio/')){await transcribeAudioFile(file);continue}
     if(!ai){toast('Belge okuma için sunucuda GEMINI_API_KEY tanımlanmalı.');continue}
     try{
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error||Error('Belge okunamadı.'));reader.readAsDataURL(file)});
      const result=await api('/api/extract',{method:'POST',body:JSON.stringify({data,mediaType:file.type,form,description})});
      (result.result.answers||[]).forEach(answer=>{if(answer.confidence==='high'||answer.confidence==='medium')review[answer.key]={...answer,source:'document',sourceLabel:file.name,evidence:answer.evidence||''}});
     }catch(error){toast(`${file.name}: ${error.message}`)}
    }
   }finally{processingUpload=false;draw()}
  }
 function draw(){
  if(submitted){app.innerHTML=`<div class="client-shell panel"><div class="client-brand">Formika · ${esc(form.sectorName||'Form')}</div><h1>Yanıtınız gönderildi</h1><p class="sub">Katkınız için teşekkürler.</p><button class="btn outline" id="startAnotherResponse">Yeni yanıt başlat</button></div>`;$('#startAnotherResponse').onclick=()=>{submitted=false;draftAnswers={...knownData};saved={};description='';review={};currentSectionTitle='';draw()};return}
  const answers=answerState(),active=activeList(),done=active.filter(question=>hasAnswer(answers[question.key])).length,total=active.length,progress=Math.round(done/Math.max(1,total)*100);
  const sections=form.sections.map(section=>({title:section.title,questions:active.filter(question=>question.section===section.title)})).filter(section=>section.questions.length);
  if(!sections.some(section=>section.title===currentSectionTitle)){const first=sections.find(section=>section.questions.some(question=>!hasAnswer(answers[question.key])))||sections[0];currentSectionTitle=first?.title||''}
  const section=sections.find(item=>item.title===currentSectionTitle)||sections[0],sectionIndex=Math.max(0,sections.findIndex(item=>item.title===section?.title));
  const remaining=section?section.questions.filter(question=>!hasAnswer(answers[question.key])||activeMultiKey===question.key):[],shown=showCompleted?(section?.questions||[]):remaining;
  const profileName=knownProfile.contactName||'',profileAddress=knownProfile.propertyAddress||knownData.address||'',knownValues=[profileName&&`İletişim kişisi: ${esc(profileName)}`,profileAddress&&`Mülk adresi: ${esc(profileAddress)}`].filter(Boolean);
  app.innerHTML=`<div class="client-shell">${previewMode?'<div class="preview-banner"><b>Form önizlemesi</b><span>Yanıtlar kaydedilmez ve gönderilemez.</span><a href="index.html">Yönetim alanına dön</a></div>':''}<div class="client-brand">Formika · ${esc(form.sectorName||'Form')}</div><div class="client-hero"><h1 style="font:700 30px League Spartan;margin:10px 0">${esc(form.title)}</h1><p class="sub">${esc(form.description||'Bilgileri dilediğiniz şekilde paylaşın. Sistem bulabildiğini eşleştirir, yalnızca eksikleri sorar.')}</p></div>${knownValues.length?`<div class="panel known-card"><div class="panel-head"><div><h2>Lifesycle kaydından alınan bilgiler</h2><p class="sub">Bunlar forma önceden aktarıldı; yeniden cevaplamanız gerekmiyor.</p></div><span class="pill green">${esc(knownProfile.source||'Lifesycle kaydı')}</span></div><div class="known-values">${knownValues.map(value=>`<span>${value}</span>`).join('')}</div><button class="btn outline small" id="editKnown">Bilgiler yanlışsa düzelt</button>${showKnownEdit?`<div class="grid2"><div class="field"><label>İletişim kişisi</label><input id="editKnownName" value="${esc(profileName)}"></div><div class="field"><label>Mülk adresi</label><input id="editKnownAddress" value="${esc(profileAddress)}"></div><button id="saveKnown" class="btn small">Bilgileri güncelle</button></div>`:''}</div>`:''}<div class="panel"><div class="panel-head"><div><h2>Bilgiyi kolayca paylaşın</h2><p class="sub">Açıklama yazın, belge veya ses kaydı ekleyin. Bulunan cevaplar onayınıza sunulur.</p></div><span class="pill">${done} / ${total} alan tamamlandı</span></div><div class="progress-line"><i style="width:${progress}%"></i></div><div class="progress-meta"><span>${progress}% tamamlandı</span><span>${active.filter(question=>question.required&&!hasAnswer(answers[question.key])).length} zorunlu alan kaldı</span></div><div class="field"><label>Ev, işlem veya kendiniz hakkında bildiklerinizi kendi cümlelerinizle yazın</label><textarea id="description" placeholder="Örn. Adım Ayşe. Mülkü 2016'da aldım; mutfağı 2022'de yeniledim.">${esc(description)}</textarea><div class="row"><button class="btn outline small" id="useDescription">Açıklamadan yanıt öner</button><span class="source-note">Yanıtlar otomatik eklenmez; önce siz kontrol edersiniz.</span></div></div><div class="field"><label>Belge veya ses dosyası ekleyin</label><label class="upload-zone"><input id="documents" type="file" accept="application/pdf,image/*,audio/*" multiple>＋ Dosya seçin<br><span class="source-note">PDF, görsel veya ses kaydı</span></label><div class="row record-controls">${mediaRecorder?.state==='recording'?'<span class="recording-status">● Kayıt sürüyor</span><button type="button" class="btn outline small" id="stopAudioRecording">Kaydı durdur</button>':`<button type="button" class="btn outline small" id="startAudioRecording" ${processingUpload?'disabled':''}>Ses kaydı yap</button>`}${processingUpload?'<span class="source-note">Dosya işleniyor…</span>':''}<span class="source-note">Doğrudan kayıt en fazla 2 dakika sürer.</span></div>${pendingTranscript?`<div class="transcript-review"><label for="transcriptText"><b>Ses kaydının yazıya çevrilmiş hâli</b><span class="source-note">${esc(pendingTranscriptSource)} · Önerilerden önce metni kontrol edip düzenleyebilirsiniz.</span></label><textarea id="transcriptText" rows="4">${esc(pendingTranscript)}</textarea><button type="button" class="btn small" id="suggestFromTranscript">Bu metinden yanıt öner</button></div>`:''}<div id="docReview"></div></div></div>${section?`<div class="panel"><div class="section-top"><div><span class="eyebrow">BÖLÜM ${sectionIndex+1} / ${sections.length}</span><h2>${esc(section.title)}</h2></div><span class="pill ${remaining.length?'orange':'green'}">${remaining.length?remaining.length+' eksik':'Bölüm tamamlandı'}</span></div><nav class="section-nav" aria-label="Form bölümleri">${sections.map((item,index)=>`<button class="section-step ${item.title===section.title?'active':''}" data-section="${esc(item.title)}"><span>${index+1}</span>${esc(item.title)}<small>${item.questions.filter(question=>!hasAnswer(answers[question.key])||activeMultiKey===question.key).length} eksik</small></button>`).join('')}</nav>${shown.length?shown.map(question=>`<div class="q-card"><div class="q-label">${esc(question.label)} ${question.required?'<span class="required">*</span>':''}</div>${fieldHTML(question,draftAnswers[question.key]??saved.answers?.[question.key]??knownData[question.key]??'')}${question.source?`<p class="source-note">Form kaynağı: ${esc(question.source)}</p>`:''}${review[question.key]?`<div class="evidence"><span class="evidence-source">${esc(review[question.key].source==='audio'?'Ses kaydı':review[question.key].source==='document'?'Belge':'Açıklama')} · ${esc(review[question.key].sourceLabel||'')}</span><b>Öneri: ${esc(normalizeAnswer(question,review[question.key].value))}</b><span>${esc(review[question.key].evidence||'Bu öneri kaynak içeriğe dayanıyor.')} · ${esc(review[question.key].confidence||'')} güven</span></div><div class="review-actions"><button class="btn small" data-accept="${esc(question.key)}">Öneriyi kabul et</button><button class="btn outline small" data-reject="${esc(question.key)}">Reddet</button></div>`:''}${question.type==='checkbox'?`<button class="btn outline small" data-finish-multi="${esc(question.key)}">Seçimi tamamla</button>`:''}</div>`).join(''):'<div class="empty"><b>Bu bölümde eksik bilgi yok.</b>Başka bir bölüme geçebilir veya tamamlanan yanıtları gözden geçirebilirsiniz.</div>'}<div class="footer-actions"><button class="btn outline" id="prevSection" ${sectionIndex===0?'disabled':''}>← Önceki</button><button class="btn outline small" id="toggleCompleted">${showCompleted?'Eksik alanları göster':'Tamamlanan yanıtları düzenle'}</button><button class="btn" id="nextSection" ${sectionIndex>=sections.length-1?'disabled':''}>Sonraki bölüm →</button></div></div>`:'<div class="panel empty"><b>Tüm bölümler tamamlandı.</b>Yanıtları son kez gözden geçirin ve gönderin.</div>'}<div class="panel"><div class="footer-actions">${previewMode?'<span class="source-note">Önizleme; yanıtlar kaydedilmez.</span>':'<span class="source-note">İlerlemeniz otomatik kaydedilir; daha sonra devam edebilirsiniz.</span>'}${previewMode?'<button class="btn" disabled>Önizleme · yanıt gönderimi kapalı</button>':'<button class="btn" id="submit">Yanıtları gönder</button>'}</div></div></div>`;
  $('#description').oninput=event=>{description=event.target.value;saveLocal()};
  $('#useDescription').onclick=()=>window.formikaSuggest(description,'description');
  $('#suggestFromTranscript')?.addEventListener('click',async event=>{
   const text=$('#transcriptText').value.trim();if(!text){toast('Önce ses metnini kontrol edin.');return}
   event.currentTarget.disabled=true;const sourceLabel=pendingTranscriptSource||'Ses kaydı';description+=(description?'\n':'')+text;$('#description').value=description;saveLocal();pendingTranscript='';pendingTranscriptSource='';draw();
   await window.formikaSuggest(text,'audio',sourceLabel);
  });
  $('#startAudioRecording')?.addEventListener('click',async()=>{
   if(!audioAI){toast('Ses çözümleme için sunucuda GEMINI_API_KEY tanımlanmalı.');return}
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Bu tarayıcı doğrudan ses kaydını desteklemiyor. Ses dosyası yükleyebilirsiniz.');return}
   try{
    mediaStream=await navigator.mediaDevices.getUserMedia({audio:true});
    const options=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?{mimeType:'audio/webm;codecs=opus'}:{};
    mediaRecorder=new MediaRecorder(mediaStream,options);const chunks=[];
    mediaRecorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
    mediaRecorder.onerror=event=>toast('Ses kaydı başarısız: '+(event.error?.message||'Tarayıcı hatası'));
    mediaRecorder.onstop=async()=>{
     if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;
     const type=mediaRecorder.mimeType||chunks[0]?.type||'audio/webm',blob=new Blob(chunks,{type});
     mediaStream?.getTracks().forEach(track=>track.stop());mediaStream=null;mediaRecorder=null;
     if(!blob.size){toast('Ses kaydı boş; tekrar deneyin.');draw();return}
     try{await processFiles([await recordingToWav(blob)])}catch(error){toast('Ses kaydı hazırlanamadı: '+error.message);draw()}
    };
    mediaRecorder.start();recordingTimeout=setTimeout(()=>{if(mediaRecorder?.state==='recording'){mediaRecorder.stop();toast('2 dakikalık kayıt sınırına ulaşıldı.')}} ,120000);draw();
   }catch(error){if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;mediaStream?.getTracks().forEach(track=>track.stop());mediaStream=null;mediaRecorder=null;toast('Ses kaydı başlatılamadı: '+error.message)}
  });
  $('#stopAudioRecording')?.addEventListener('click',()=>{if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;if(mediaRecorder?.state==='recording')mediaRecorder.stop()});
  document.querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>{currentSectionTitle=button.dataset.section;draw()});
  $('#prevSection')?.addEventListener('click',()=>{if(sectionIndex>0){currentSectionTitle=sections[sectionIndex-1].title;draw()}});
  $('#nextSection')?.addEventListener('click',()=>{if(sectionIndex<sections.length-1){currentSectionTitle=sections[sectionIndex+1].title;draw()}});
  $('#toggleCompleted')?.addEventListener('click',()=>{showCompleted=!showCompleted;draw()});
  $('#editKnown')?.addEventListener('click',()=>{showKnownEdit=!showKnownEdit;draw()});
  $('#saveKnown')?.addEventListener('click',()=>{knownProfile.contactName=normalizeName($('#editKnownName').value);knownProfile.propertyAddress=$('#editKnownAddress').value.trim().replace(/\s+/g,' ');knownData.address=knownProfile.propertyAddress;draftAnswers.address=knownData.address;showKnownEdit=false;saveLocal();draw()});
  document.querySelectorAll('[id^="field-"]').forEach(element=>{const key=element.id.slice(6),question=active.find(item=>item.key===key);element.oninput=()=>{draftAnswers[key]=element.type==='file'?[...element.files].map(file=>file.name):element.value;saveLocal()};element.onchange=()=>{draftAnswers[key]=element.type==='file'?[...element.files].map(file=>file.name):normalizeAnswer(question||{key},element.value);if(element.type!=='file')element.value=draftAnswers[key];saveLocal();draw()}});
  document.querySelectorAll('[data-option]').forEach(button=>button.onclick=()=>{const key=button.dataset.option,question=active.find(item=>item.key===key),option=button.dataset.value;if(question?.type==='checkbox'){const values=Array.isArray(draftAnswers[key])?[...draftAnswers[key]]:[],index=values.indexOf(option);if(index>=0)values.splice(index,1);else values.push(option);draftAnswers[key]=values;activeMultiKey=key;saveLocal();draw()}else{draftAnswers[key]=normalizeAnswer(question||{key},option);saveLocal();draw()}});
  document.querySelectorAll('[data-finish-multi]').forEach(button=>button.onclick=()=>{activeMultiKey=null;saveLocal();draw()});
  document.querySelectorAll('[data-accept]').forEach(button=>button.onclick=()=>{const question=active.find(item=>item.key===button.dataset.accept);draftAnswers[button.dataset.accept]=normalizeAnswer(question||{key:button.dataset.accept},review[button.dataset.accept].value);delete review[button.dataset.accept];saveLocal();draw()});
  document.querySelectorAll('[data-reject]').forEach(button=>button.onclick=()=>{delete review[button.dataset.reject];draw()});
  $('#documents').onchange=event=>{if(event.target.files.length)processFiles([...event.target.files])};
  const submitButton=$('#submit');
  if(submitButton)submitButton.onclick=async()=>{
   const answers=answerState(),missing=activeList().filter(question=>question.required&&!hasAnswer(answers[question.key]));
   if(missing.length){currentSectionTitle=missing[0].section;showCompleted=false;draw();toast(`${missing.length} zorunlu alan kaldı; ilk eksik bölüme gittim.`);return}
   saved={...saved,description,answers:{...(saved.answers||{}),...draftAnswers},knownData,knownProfile,status:'submitted'};
   try{await api(`/api/forms/${id}/responses`,{method:'POST',body:JSON.stringify({answers:saved.answers,knownProfile,description,status:'submitted'})})}
   catch(error){saved={...saved,status:'draft'};saveLocal();toast('Yanıtlar bu tarayıcıda saklandı. '+error.message);return}
   try{sessionStorage.removeItem('formika-'+id)}catch{}
   saved={};draftAnswers={...knownData};description='';review={};submitted=true;draw();toast('Yanıtlarınız gönderildi. Teşekkürler!')
  };
 }
 draw();
}
