const paths = {
  edit:'<path d="m14 5 5 5M4 20l4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20z"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>',
  regenerate:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 7l2 5M4 12l2 5a7 7 0 0 0 12.4-2"/>',
  check:'<path d="m5 12 4 4L19 6"/>'
};
export function iconMarkup(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[name]+'</svg>';
}
export function setActionIcon(button,name,label) {
  button.innerHTML=iconMarkup(name);
  button.title=label; button.setAttribute("aria-label",label);
}
export function actionButton(name,label) {
  const button=document.createElement("button"); button.type="button";
  setActionIcon(button,name,label); return button;
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const previous=document.activeElement, field=document.createElement("textarea");
    field.value=text; field.style.position="fixed"; field.style.opacity="0";
    document.body.append(field); field.select();
    let copied=false;
    try {copied=document.execCommand("copy");} finally {field.remove();previous?.focus();}
    return copied;
  }
}
export async function copyWithFeedback(button,text,label="Copy") {
  let copied=false;
  try {copied=await copyText(text);} catch {}
  setActionIcon(button,copied ? "check" : "copy",copied ? "Copied" : "Copy failed");
  setTimeout(()=>{if(button.isConnected) setActionIcon(button,"copy",label);},1500);
}
