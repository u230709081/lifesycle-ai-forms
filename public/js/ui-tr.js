window.FORMIKA_UI_TR = {
  fieldTypes: {
    text: 'Short answer',
    textarea: 'Long answer',
    select: 'Dropdown',
    radio: 'Single choice',
    checkbox: 'Multiple choice',
    date: 'Date',
    email: 'Email',
    phone: 'Phone',
    number: 'Number',
    file: 'File'
  }
};

const editorApp=document.querySelector('#app');
if(editorApp){
  new MutationObserver(()=>{
    editorApp.querySelectorAll('.question-row .source-note').forEach(element=>{
      const [type,...rest]=element.textContent.trim().split(/\s+/),translated=window.FORMIKA_UI_TR.fieldTypes[type];
      if(translated)element.textContent=[translated,...rest].join(' ');
    });
    editorApp.querySelectorAll('#qType option').forEach(option=>{
      const type=option.getAttribute('value')||option.textContent.trim(),translated=window.FORMIKA_UI_TR.fieldTypes[type];
      if(translated&&option.textContent!==translated){option.setAttribute('value',type);option.textContent=translated}
    });
  }).observe(editorApp,{childList:true,subtree:true});
}