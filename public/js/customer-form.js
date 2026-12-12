async function renderCustomer(id){
 let form;
 try{
  form=await api((location.protocol==='file:'||previewMode?'/api/forms/':'/api/public/forms/')+id);
 }catch{
  app.innerHTML='<div class="client-shell panel"><h2>Form not found</h2><p>The link may be invalid.</p></div>';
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
  if(!text?.trim()){toast('Write a short description first.');return}
  let suggestions=[];
  try{
   if(ai){const response=await api('/api/suggest',{method:'POST',body:JSON.stringify({description:text,form})});suggestions=response.result?.answers||[]}
   else suggestions=localSuggest(text,form);
   const byKey=new Map(activeList().map(question=>[question.key,question]));
   for(const item of suggestions){const question=byKey.get(item.key);if(!question||hasAnswer(answerState()[item.key])||!hasAnswer(item.value)||item.confidence==='low')continue;review[item.key]={...item,value:normalizeAnswer(question,item.value),source,sourceLabel:sourceLabel||'Description'}}
   if(!Object.keys(review).length){toast('No new reliable answers could be matched.');return}
   showCompleted=false;const first=activeList().find(question=>review[question.key]);if(first)currentSectionTitle=first.section;draw();toast(`${Object.keys(review).length} answer suggestion(s) found; awaiting your approval.`)
  }catch(error){toast('Could not get answer suggestions: '+error.message)}
 };
  async function transcribeAudioFile(file){
   if(!audioAI){toast('GEMINI_API_KEY must be set on the server for audio transcription.');return}
   try{
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error||Error('Could not read audio file.'));reader.readAsDataURL(file)});
    const mediaType=file.type||'audio/wav',transcription=await api('/api/transcribe',{method:'POST',body:JSON.stringify({data,filename:file.name,mediaType})});
    if(!transcription.text?.trim()){toast('No speech detected in the audio recording.');return}
    pendingTranscript=transcription.text.trim();pendingTranscriptSource=file.name;draw();toast('Audio transcribed. Review the text and request answer suggestions.');
   }catch(error){toast('Could not transcribe audio: '+error.message)}
  }
  async function recordingToWav(blob){
   const AudioContextType=window.AudioContext||window.webkitAudioContext;if(!AudioContextType)throw Error('Audio recording cannot be converted to WAV in this browser.');
   const context=new AudioContextType();
   try{
    const audio=await context.decodeAudioData(await blob.arrayBuffer()),sampleRate=16000,frameCount=Math.ceil(audio.length*sampleRate/audio.sampleRate),dataBytes=frameCount*2,buffer=new ArrayBuffer(44+dataBytes),view=new DataView(buffer);
    const write=(offset,value)=>{for(let index=0;index<value.length;index++)view.setUint8(offset+index,value.charCodeAt(index))};
    write(0,'RIFF');view.setUint32(4,36+dataBytes,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,dataBytes,true);
    for(let index=0;index<frameCount;index++){const position=index*audio.sampleRate/sampleRate,left=Math.floor(position),right=Math.min(left+1,audio.length-1),fraction=position-left;let sample=0;for(let channel=0;channel<audio.numberOfChannels;channel++){const samples=audio.getChannelData(channel);sample+=(samples[left]*(1-fraction)+samples[right]*fraction)/audio.numberOfChannels}view.setInt16(44+index*2,Math.max(-1,Math.min(1,sample))*(sample<0?32768:32767),true)}
    return new File([buffer],'voice-recording.wav',{type:'audio/wav'});
   }finally{await context.close()}
  }
  async function processFiles(files){
   processingUpload=true;draw();
   try{
    for(const file of files){
     if(file.type.startsWith('audio/')){await transcribeAudioFile(file);continue}
     if(!ai){toast('GEMINI_API_KEY must be set on the server for document scanning.');continue}
     try{
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error||Error('Could not read document.'));reader.readAsDataURL(file)});
      const result=await api('/api/extract',{method:'POST',body:JSON.stringify({data,mediaType:file.type,form,description})});
      (result.result.answers||[]).forEach(answer=>{if(answer.confidence==='high'||answer.confidence==='medium')review[answer.key]={...answer,source:'document',sourceLabel:file.name,evidence:answer.evidence||''}});
     }catch(error){toast(`${file.name}: ${error.message}`)}
    }
   }finally{processingUpload=false;draw()}
  }
 function draw(){
  if(submitted){app.innerHTML=`<div class="client-shell panel"><div class="client-brand">Formika · ${esc(form.sectorName||'Form')}</div><h1>Your response has been submitted</h1><p class="sub">Thank you for your contribution.</p><button class="btn outline" id="startAnotherResponse">Start another response</button></div>`;$('#startAnotherResponse').onclick=()=>{submitted=false;draftAnswers={...knownData};saved={};description='';review={};currentSectionTitle='';draw()};return}
  const answers=answerState(),active=activeList(),done=active.filter(question=>hasAnswer(answers[question.key])).length,total=active.length,progress=Math.round(done/Math.max(1,total)*100);
  const sections=form.sections.map(section=>({title:section.title,questions:active.filter(question=>question.section===section.title)})).filter(section=>section.questions.length);
  if(!sections.some(section=>section.title===currentSectionTitle)){const first=sections.find(section=>section.questions.some(question=>!hasAnswer(answers[question.key])))||sections[0];currentSectionTitle=first?.title||''}
  const section=sections.find(item=>item.title===currentSectionTitle)||sections[0],sectionIndex=Math.max(0,sections.findIndex(item=>item.title===section?.title));
  const remaining=section?section.questions.filter(question=>!hasAnswer(answers[question.key])||activeMultiKey===question.key):[],shown=showCompleted?(section?.questions||[]):remaining;
  const profileName=knownProfile.contactName||'',profileAddress=knownProfile.propertyAddress||knownData.address||'',knownValues=[profileName&&`Contact person: ${esc(profileName)}`,profileAddress&&`Property address: ${esc(profileAddress)}`].filter(Boolean);
  app.innerHTML=`<div class="client-shell">${previewMode?'<div class="preview-banner"><b>Form preview</b><span>Responses are not saved or submitted.</span><a href="index.html">Back to admin area</a></div>':''}<div class="client-brand">Formika · ${esc(form.sectorName||'Form')}</div><div class="client-hero"><h1 style="font:700 30px League Spartan;margin:10px 0">${esc(form.title)}</h1><p class="sub">${esc(form.description||'Share information in whatever way suits you best. The system matches what it can and asks only for what is missing.')}</p></div>${knownValues.length?`<div class="panel known-card"><div class="panel-head"><div><h2>Details from your Lifesycle record</h2><p class="sub">These have been pre-filled into the form; no need to answer them again.</p></div><span class="pill green">${esc(knownProfile.source||'Lifesycle record')}</span></div><div class="known-values">${knownValues.map(value=>`<span>${value}</span>`).join('')}</div><button class="btn outline small" id="editKnown">Correct if details are wrong</button>${showKnownEdit?`<div class="grid2"><div class="field"><label>Contact person</label><input id="editKnownName" value="${esc(profileName)}"></div><div class="field"><label>Property address</label><input id="editKnownAddress" value="${esc(profileAddress)}"></div><button id="saveKnown" class="btn small">Update details</button></div>`:''}</div>`:''}<div class="panel"><div class="panel-head"><div><h2>Share information easily</h2><p class="sub">Write a description, or attach a document or audio recording. Matched answers will appear for your approval.</p></div><span class="pill">${done} / ${total} fields completed</span></div><div class="progress-line"><i style="width:${progress}%"></i></div><div class="progress-meta"><span>${progress}% completed</span><span>${active.filter(question=>question.required&&!hasAnswer(answers[question.key])).length} required fields remaining</span></div><div class="field"><label>Describe what you know about the property, transaction, or yourself in your own words</label><textarea id="description" placeholder="e.g. My name is Jane. I bought the property in 2016 and renovated the kitchen in 2022.">${esc(description)}</textarea><div class="row"><button class="btn outline small" id="useDescription">Suggest answers from description</button><span class="source-note">Answers are not added automatically; you review them first.</span></div></div><div class="field"><label>Attach documents or audio files</label><label class="upload-zone"><input id="documents" type="file" accept="application/pdf,image/*,audio/*" multiple>＋ Choose files<br><span class="source-note">PDF, image, or audio recording</span></label><div class="row record-controls">${mediaRecorder?.state==='recording'?'<span class="recording-status">● Recording</span><button type="button" class="btn outline small" id="stopAudioRecording">Stop recording</button>':`<button type="button" class="btn outline small" id="startAudioRecording" ${processingUpload?'disabled':''}>Record audio</button>`}${processingUpload?'<span class="source-note">Processing file…</span>':''}<span class="source-note">Direct recording is up to 2 minutes.</span></div>${pendingTranscript?`<div class="transcript-review"><label for="transcriptText"><b>Audio transcript</b><span class="source-note">${esc(pendingTranscriptSource)} · You can review and edit the text before requesting suggestions.</span></label><textarea id="transcriptText" rows="4">${esc(pendingTranscript)}</textarea><button type="button" class="btn small" id="suggestFromTranscript">Suggest answers from this text</button></div>`:''}<div id="docReview"></div></div></div>${section?`<div class="panel"><div class="section-top"><div><span class="eyebrow">SECTION ${sectionIndex+1} / ${sections.length}</span><h2>${esc(section.title)}</h2></div><span class="pill ${remaining.length?'orange':'green'}">${remaining.length?remaining.length+' remaining':'Section complete'}</span></div><nav class="section-nav" aria-label="Form sections">${sections.map((item,index)=>`<button class="section-step ${item.title===section.title?'active':''}" data-section="${esc(item.title)}"><span>${index+1}</span>${esc(item.title)}<small>${item.questions.filter(question=>!hasAnswer(answers[question.key])||activeMultiKey===question.key).length} remaining</small></button>`).join('')}</nav>${shown.length?shown.map(question=>`<div class="q-card"><div class="q-label">${esc(question.label)} ${question.required?'<span class="required">*</span>':''}</div>${fieldHTML(question,draftAnswers[question.key]??saved.answers?.[question.key]??knownData[question.key]??'')}${question.source?`<p class="source-note">Form source: ${esc(question.source)}</p>`:''}${review[question.key]?`<div class="evidence"><span class="evidence-source">${esc(review[question.key].source==='audio'?'Audio recording':review[question.key].source==='document'?'Document':'Description')} · ${esc(review[question.key].sourceLabel||'')}</span><b>Suggestion: ${esc(normalizeAnswer(question,review[question.key].value))}</b><span>${esc(review[question.key].evidence||'This suggestion is based on the source content.')} · ${esc(review[question.key].confidence||'')} confidence</span></div><div class="review-actions"><button class="btn small" data-accept="${esc(question.key)}">Accept suggestion</button><button class="btn outline small" data-reject="${esc(question.key)}">Reject</button></div>`:''}${question.type==='checkbox'?`<button class="btn outline small" data-finish-multi="${esc(question.key)}">Done selecting</button>`:''}</div>`).join(''):'<div class="empty"><b>No missing information in this section.</b>You can move to another section or review completed answers.</div>'}<div class="footer-actions"><button class="btn outline" id="prevSection" ${sectionIndex===0?'disabled':''}>← Previous</button><button class="btn outline small" id="toggleCompleted">${showCompleted?'Show missing fields':'Edit completed answers'}</button><button class="btn" id="nextSection" ${sectionIndex>=sections.length-1?'disabled':''}>Next section →</button></div></div>`:'<div class="panel empty"><b>All sections completed.</b>Do a final review of your answers and submit.</div>'}<div class="panel"><div class="footer-actions">${previewMode?'<span class="source-note">Preview; responses are not saved.</span>':'<span class="source-note">Your progress is saved automatically; you can continue later.</span>'}${previewMode?'<button class="btn" disabled>Preview · submission disabled</button>':'<button class="btn" id="submit">Submit answers</button>'}</div></div></div>`;
  $('#description').oninput=event=>{description=event.target.value;saveLocal()};
  $('#useDescription').onclick=()=>window.formikaSuggest(description,'description');
  $('#suggestFromTranscript')?.addEventListener('click',async event=>{
   const text=$('#transcriptText').value.trim();if(!text){toast('Review the transcript text first.');return}
   event.currentTarget.disabled=true;const sourceLabel=pendingTranscriptSource||'Audio recording';description+=(description?'\n':'')+text;$('#description').value=description;saveLocal();pendingTranscript='';pendingTranscriptSource='';draw();
   await window.formikaSuggest(text,'audio',sourceLabel);
  });
  $('#startAudioRecording')?.addEventListener('click',async()=>{
   if(!audioAI){toast('GEMINI_API_KEY must be set on the server for audio transcription.');return}
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('This browser does not support direct audio recording. You can upload an audio file.');return}
   try{
    mediaStream=await navigator.mediaDevices.getUserMedia({audio:true});
    const options=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?{mimeType:'audio/webm;codecs=opus'}:{};
    mediaRecorder=new MediaRecorder(mediaStream,options);const chunks=[];
    mediaRecorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
    mediaRecorder.onerror=event=>toast('Audio recording failed: '+(event.error?.message||'Browser error'));
    mediaRecorder.onstop=async()=>{
     if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;
     const type=mediaRecorder.mimeType||chunks[0]?.type||'audio/webm',blob=new Blob(chunks,{type});
     mediaStream?.getTracks().forEach(track=>track.stop());mediaStream=null;mediaRecorder=null;
     if(!blob.size){toast('Recording is empty; please try again.');draw();return}
     try{await processFiles([await recordingToWav(blob)])}catch(error){toast('Could not prepare audio recording: '+error.message);draw()}
    };
    mediaRecorder.start();recordingTimeout=setTimeout(()=>{if(mediaRecorder?.state==='recording'){mediaRecorder.stop();toast('Reached the 2-minute recording limit.')}} ,120000);draw();
   }catch(error){if(recordingTimeout)clearTimeout(recordingTimeout);recordingTimeout=null;mediaStream?.getTracks().forEach(track=>track.stop());mediaStream=null;mediaRecorder=null;toast('Could not start audio recording: '+error.message)}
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
   if(missing.length){currentSectionTitle=missing[0].section;showCompleted=false;draw();toast(`${missing.length} required field(s) remaining; jumped to the first incomplete section.`);return}
   saved={...saved,description,answers:{...(saved.answers||{}),...draftAnswers},knownData,knownProfile,status:'submitted'};
   try{await api(`/api/forms/${id}/responses`,{method:'POST',body:JSON.stringify({answers:saved.answers,knownProfile,description,status:'submitted'})})}
   catch(error){saved={...saved,status:'draft'};saveLocal();toast('Answers saved in this browser. '+error.message);return}
   try{sessionStorage.removeItem('formika-'+id)}catch{}
   saved={};draftAnswers={...knownData};description='';review={};submitted=true;draw();toast('Your answers have been submitted. Thank you!')
  };
 }
 draw();
}