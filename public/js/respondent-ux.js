const respondentApp=document.querySelector('#app');

function placeProgressAboveQuestions(){
 const line=respondentApp?.querySelector('.progress-line');
 const meta=respondentApp?.querySelector('.progress-meta');
 const sectionPanel=respondentApp?.querySelector('.section-top')?.closest('.panel');
 const sectionNav=sectionPanel?.querySelector('.section-nav');
 if(!line||!meta||!sectionPanel||!sectionNav)return;
 if(line.parentElement!==sectionPanel||line.previousElementSibling!==sectionNav){
  sectionNav.insertAdjacentElement('afterend',line);
  line.insertAdjacentElement('afterend',meta);
 }
}

function advanceCompletedSection(interactionWasRequired){
 const next=respondentApp?.querySelector('#nextSection');
 const completedToggle=respondentApp?.querySelector('#toggleCompleted');
 if(!next||next.disabled||completedToggle?.textContent.includes('Eksik alanları göster'))return;
 if(respondentApp.querySelector('.q-card .required'))return;
 if(!interactionWasRequired&&respondentApp.querySelector('.q-card'))return;
 next.click();
}

if(respondentApp){
 new MutationObserver(placeProgressAboveQuestions).observe(respondentApp,{childList:true,subtree:true});
 document.addEventListener('change',event=>{
  if(event.target instanceof Element){const question=event.target.closest('.q-card');if(question)setTimeout(()=>advanceCompletedSection(Boolean(question.querySelector('.required'))),0)}
 });
 document.addEventListener('click',event=>{
  if(event.target instanceof Element){const question=event.target.closest('.q-card [data-option], .q-card [data-finish-multi], .q-card [data-accept]')?.closest('.q-card');if(question)setTimeout(()=>advanceCompletedSection(Boolean(question.querySelector('.required'))),0)}
 });
}
