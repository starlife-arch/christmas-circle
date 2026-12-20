import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";
const $ = id => document.getElementById(id);
const safe = value => String(value ?? "").replace(/[&<>"\x27]/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "\x27":"&#39;" }[char]));
const labels = { submitted:"Submitted", under_review:"Under review", more_information_required:"More information required", information_received:"Information received", shortlisted:"Shortlisted", selected:"Selected", not_selected:"Not selected", appeal_submitted:"Appeal submitted", appeal_accepted:"Appeal accepted", appeal_declined:"Appeal declined" };
const statuses = Object.keys(labels);
let auth, activeUser = null;
const message = (id, text, error=false) => { const el=$(id); el.textContent=text; el.classList.toggle("error",error); };
try { auth = getAuth(initializeApp(firebaseConfig)); } catch (error) { message("admin-login-message","Administrator sign-in is unavailable.",true); $("admin-login-form").querySelector("button").disabled = true; }
async function communications(action, values={}) {
 if (!activeUser) throw new Error("Please sign in again.");
 const token=await activeUser.getIdToken();
 const response=await fetch("/.netlify/functions/communications",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action,...values})});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"The request could not be completed.");return data;
}
async function api(action, values={}) {
 if (!activeUser) throw new Error("Please sign in again.");
 const token=await activeUser.getIdToken();
 const response=await fetch("/.netlify/functions/admin-applications",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action,...values})});
 const data=await response.json(); if(!response.ok) throw new Error(data.error||"The request could not be completed."); return data;
}
function render(applications) {
 const host=$("admin-list");
 if(!applications.length){host.innerHTML="<div class=\"empty-state\"><b>No applications yet.</b><p>New applications will appear here after the campaign is securely opened.</p></div>";return;}
 host.innerHTML=applications.map(app=>{
  const a=app.applicant||{};
  const originalQuestions=[["name","Full legal names"],["country","Country of residence"],["whatsapp","WhatsApp number"],["city","City or town"],["contact","Preferred contact method"],["since","When and where the friendship began"],["howBecameFriends","How they became friends"],["howStayInTouch","How they stay in touch"],["memorableExperience","Most memorable experience together"],["whyConsider","Why this friendship should be considered"],["memoriesDescription","Description of uploaded memories"],["giftWish","Requested gift"],["giftReason","Why this gift matters"],["tripPreferences","Travel preferences"],["payoutPreference","Preferred payout channel"],["dateVaultAwareness","Have they heard of DateVault?"],["dateVaultDiscovery","How they heard about DateVault"],["dateVaultMembership","DateVault membership"]];
  const missingOriginal=originalQuestions.filter(([key])=>!String(a[key]??"").trim());
  const missingChoices=missingOriginal.length?'<fieldset class="missing-answer-picker"><legend>Unanswered application questions</legend>'+missingOriginal.map(([key,label])=>'<label><input type="checkbox" class="missing-answer-checkbox" data-source-key="'+key+'" data-label="'+safe(label)+'" checked> '+safe(label)+'</label>').join('')+'</fieldset>':'<p class="auth-message">No unanswered original questions were found.</p>';
  const media=(app.media||[]).map((item,index)=>"<button class=\"media-view\" type=\"button\" data-media-id=\""+safe(app.id)+"\" data-media-index=\""+index+"\">View "+(item.resourceType==="video"?"video":"photo")+" "+(index+1)+"</button>").join(" ");
  const options=[...new Set([app.status,...statuses])].map(status=>"<option value=\""+status+"\" "+(app.status===status?"selected":"")+">"+(labels[status]||status)+"</option>").join("");
  const history=(app.timeline||[]).map(item=>"<li><b>"+safe(item.title)+"</b><span>"+safe(item.message)+"</span><small>"+safe(item.dateLabel)+(item.actor?" · "+safe(item.actor):"")+"</small></li>").join("");
  return "<article class=\"admin-application\" data-app-id=\""+safe(app.id)+"\">"+
   "<div class=\"admin-app-head\"><div><small>APPLICATION REFERENCE</small><h2>"+safe(app.reference)+"</h2></div><span class=\"status-pill\">"+safe(labels[app.status]||app.status)+"</span></div>"+
   "<div class=\"admin-details\"><p><b>Applicant</b>"+safe(a.name)+"</p><p><b>Email</b>"+safe(a.email)+"</p><p><b>WhatsApp</b>"+safe(a.whatsapp)+"</p><p><b>Location</b>"+safe([a.city,a.country].filter(Boolean).join(", "))+"</p><p><b>Submitted</b>"+safe(app.submittedAt||"Date unavailable")+"</p><p><b>Contact preference</b>"+safe(a.contact)+"</p></div>"+
   "<section class=\"admin-story admin-all-answers\"><h3>All application answers</h3>"+Object.entries(a).map(([key,value])=>{const titles={since:"When and where the friendship began",howBecameFriends:"How they became friends",howStayInTouch:"How they stay in touch",memorableExperience:"Most memorable experience together",whyConsider:"Why this friendship should be considered",memoriesDescription:"Description of uploaded memories",giftWish:"Requested gift",giftReason:"Why this gift matters",tripPreferences:"Travel preferences",payoutPreference:"Preferred payout channel",dateVaultAwareness:"Have they heard of DateVault?",dateVaultDiscovery:"How they heard about DateVault",dateVaultMembership:"DateVault membership"};const label=titles[key]||key.replace(/([A-Z])/g," $1").replace(/^./,c=>c.toUpperCase());const shown=Array.isArray(value)?value.join(", "):typeof value==="object"&&value!==null?JSON.stringify(value):String(value??"");return "<p><b>"+safe(label)+"</b>"+(shown.trim()?safe(shown):"<span class=\"admin-empty-answer\">No answer provided</span>")+"</p>";}).join("")+"</section>"+
   "<div class=\"admin-media\"><b>Private uploads</b><div>"+(media||"No uploaded media")+"</div><div class=\"private-preview\" aria-live=\"polite\"></div></div>"+
   "<form class=\"admin-update-form\"><label>Application status<select name=\"status\">"+options+"</select></label><label>Message to applicant<textarea name=\"message\" rows=\"2\" maxlength=\"500\" required placeholder=\"Write a clear progress update…\"></textarea></label><button class=\"next\" type=\"submit\">Save update →</button><p class=\"auth-message\" role=\"status\"></p></form>"+
   (app.requestedInfo?.response?"<section class=\"communication-panel\"><h3>Additional information received</h3>"+Object.entries(app.requestedInfo.response.answers||{}).map(([key,value])=>"<p><b>"+safe(key)+"</b>: "+safe(value)+"</p>").join("")+"<p>Additional media uploaded: "+((app.requestedInfo.response.media||[]).length)+"</p></section>":"")+
   "<section class=\"admin-communications\"><h3>Request missing application answers</h3>"+missingChoices+"<p>Uncheck anything you do not want to reopen. Previously completed answers stay saved and read-only.</p><form class=\"request-info-form\" hidden><label>Explain exactly what is needed<textarea name=\"message\" maxlength=\"1500\" required placeholder=\"Explain why more information is needed and what the applicant should provide.\"></textarea></label><label>Requested written information <small>Optional · one item per line</small><textarea name=\"fields\" rows=\"3\" placeholder=\"For example: Explain what detail is missing\"></textarea></label><fieldset class=\"requested-upload-options\"><legend>Also request uploads</legend><label><input type=\"checkbox\" name=\"requestPhoto\"> Photo upload</label><label><input type=\"checkbox\" name=\"requestVideo\"> Video upload</label><small>Selected upload controls will appear in the applicant’s follow-up form.</small></fieldset><button class=\"next\" type=\"submit\">Send information request</button><p class=\"auth-message\" role=\"status\"></p></form>"+
   (app.appeal?"<h3>Appeal submitted</h3><p>"+safe(app.appeal.message)+"</p>"+(app.appeal.decision?"<p>Decision: "+safe(app.appeal.decision)+"</p>":"<form class=\"appeal-decision-form\"><label>Decision<select name=\"decision\"><option value=\"accepted\">Accept appeal</option><option value=\"declined\">Decline appeal</option></select></label><label>Message to applicant<textarea name=\"message\" required maxlength=\"1000\"></textarea></label><button class=\"next\" type=\"submit\">Save appeal decision</button><p class=\"auth-message\" role=\"status\"></p></form>"):"")+
   "<h3>Private messages</h3><div class=\"admin-message-thread\" data-admin-thread>Loading messages…</div><form class=\"admin-message-form\"><label>Reply to applicant<textarea name=\"message\" rows=\"2\" maxlength=\"2000\" required></textarea></label><button class=\"next\" type=\"submit\">Send reply</button><p class=\"auth-message\" role=\"status\"></p></form></section>"+
   "<details class=\"admin-history\"><summary>Review history</summary><ul>"+history+"</ul></details></article>";
 }).join("");
}
function requestedFields(form){
 const fields=[...form.closest(".admin-application").querySelectorAll(".missing-answer-checkbox:checked")].map(input=>({label:input.dataset.label,sourceKey:input.dataset.sourceKey,required:true,type:"textarea"}));
 const custom=form.elements.fields.value.split(String.fromCharCode(10)).map(value=>value.trim()).filter(Boolean).map(line=>{const match=line.match(/^(Photo|Video):\\s*(.+)$/i);return match?{label:match[2],required:true,type:"file",mediaType:match[1].toLowerCase()==="video"?"video":"image"}:{label:line,required:true,type:"textarea"};});
 fields.push(...custom);
 if(form.elements.requestPhoto.checked)fields.push({label:"Upload a photo",required:true,type:"file",mediaType:"image"});
 if(form.elements.requestVideo.checked)fields.push({label:"Upload a video",required:true,type:"file",mediaType:"video"});
 return fields.slice(0,10);
}
async function loadThread(card){
 const host=card.querySelector("[data-admin-thread]");
 try{const data=await communications("admin_list_messages",{id:card.dataset.appId});host.innerHTML=(data.messages||[]).map(item=>"<p><b>"+safe(item.sender==="admin"?"Admin":"Applicant")+"</b><br>"+safe(item.text)+"</p>").join("")||"No messages yet.";}
 catch(error){host.textContent=error.message;}
}
async function loadSettings(){
 try{const data=await communications("settings");const button=$("chat-toggle");if(button){button.dataset.enabled=String(data.chatEnabled);button.textContent=data.chatEnabled?"Disable applicant chat":"Enable applicant chat";}}
 catch(error){message("admin-message",error.message,true);}
}
async function loadApplications(){message("admin-message","Loading applications…");try{const data=await api("list");render(data.applications||[]);message("admin-message",(data.applications||[]).length+" application(s) loaded.");$("admin-list").querySelectorAll(".admin-application").forEach(loadThread);await loadSettings();}catch(error){message("admin-message",error.message,true);}} 
let usersPageToken=null;
function renderUsers(users,append=false){
 const host=$("admin-users-list");
 if(!append)host.innerHTML="";
 if(!append&&!(users||[]).length){host.innerHTML='<div class="empty-state">No registered accounts found.</div>';return;}
 let table=host.querySelector("table");
 if(!table){host.innerHTML='<div class="admin-users-table-wrap"><table class="admin-users-table"><thead><tr><th>#</th><th>Name</th><th>Email address</th><th>Joined</th><th>Verification</th></tr></thead><tbody></tbody></table></div>';table=host.querySelector("table");}
 const body=table.querySelector("tbody"),start=body.rows.length;
 (users||[]).forEach((user,index)=>{const row=document.createElement("tr");row.innerHTML=`<td>${start+index+1}</td><td>${safe(user.name||"Name not provided")}</td><td class="admin-user-email">${safe(user.email||"Email unavailable")}</td><td>${safe(user.createdAt||"Unavailable")}</td><td><span class="admin-verification ${user.emailVerified?"is-verified":"is-unverified"}">${user.emailVerified?"Verified":"Not verified"}</span></td>`;body.appendChild(row);});
}
async function loadUsers(append=false){
 message("admin-message","Loading registered accounts…");
 $("admin-list-panel").hidden=true;$("admin-users-panel").hidden=false;
 try{
  const data=await api("users",append&&usersPageToken?{pageToken:usersPageToken}:{});
  renderUsers(data.users||[],append);usersPageToken=data.nextPageToken||null;
  $("admin-users-more").hidden=!usersPageToken;
  message("admin-message","Registered accounts loaded. Only account names, email addresses and verification status are shown.");
 }catch(error){message("admin-message",error.message,true);}
}
$("admin-login-form").addEventListener("submit",async event=>{event.preventDefault();if(!auth)return;const button=event.currentTarget.querySelector("button");button.disabled=true;try{await signInWithEmailAndPassword(auth,$("admin-email").value.trim(),$("admin-password").value);}catch(error){message("admin-login-message",error.code==="auth/too-many-requests"?"Too many attempts. Please wait and try again.":"Sign-in failed. Check your details or administrator access.",true);}finally{button.disabled=false;}});
if (auth) onAuthStateChanged(auth,async user=>{$("admin-login").hidden=!!user;$("admin-dashboard").hidden=!user;activeUser=user;if(!user)return;try{const token=await user.getIdTokenResult();if(token.claims.admin!==true){await signOut(auth);message("admin-login-message","This account is not authorised for administrator access.",true);return;}$("admin-user").textContent=user.email||"Authorised administrator";await loadApplications();}catch(error){await signOut(auth);message("admin-login-message","Administrator access could not be verified.",true);}});
$("admin-refresh").addEventListener("click",()=> $("admin-users-panel").hidden?loadApplications():loadUsers(false));
$("admin-show-applications").addEventListener("click",loadApplications);
$("admin-show-users").addEventListener("click",()=>{usersPageToken=null;loadUsers(false);});
$("admin-users-more").addEventListener("click",()=>loadUsers(true));
$("admin-list").addEventListener("change",event=>{
 const select=event.target.closest('.admin-update-form select[name="status"]');if(!select)return;
 const card=select.closest(".admin-application"),requestForm=card.querySelector(".request-info-form");
 if(requestForm){requestForm.hidden=select.value!=="more_information_required";if(!requestForm.hidden)requestForm.scrollIntoView({behavior:"smooth",block:"center"});}
});
$("chat-toggle")?.addEventListener("click",async event=>{const button=event.currentTarget;button.disabled=true;try{const enabled=button.dataset.enabled!=="true";await communications("settings",{chatEnabled:enabled});await loadSettings();}catch(error){message("admin-message",error.message,true);}finally{button.disabled=false;}});
$("admin-signout").addEventListener("click",()=>signOut(auth));
$("admin-list").addEventListener("click",async event=>{const button=event.target.closest("[data-media-id]");if(!button)return;button.disabled=true;try{const data=await api("media",{id:button.dataset.mediaId,index:Number(button.dataset.mediaIndex)});const card=button.closest(".admin-application"),preview=card.querySelector(".private-preview"),isVideo=button.textContent.includes("video"),node=document.createElement(isVideo?"video":"img");node.src=data.url;if(isVideo){node.controls=true;node.preload="metadata";}else{node.alt="Private applicant upload";node.loading="lazy";}const wrap=document.createElement("div");wrap.className="private-media-item";wrap.appendChild(node);const expiry=document.createElement("small");expiry.textContent="Temporary private link · expires in five minutes";wrap.appendChild(expiry);preview.appendChild(wrap);}catch(error){message("admin-message",error.message,true);}finally{button.disabled=false;}});
$("admin-list").addEventListener("submit",async event=>{
 const form=event.target.closest("form");if(!form)return;event.preventDefault();
 const card=form.closest(".admin-application"),button=form.querySelector("button"),note=form.querySelector(".auth-message");button.disabled=true;note.textContent="Saving…";
 try{
  if(form.matches(".admin-update-form")){
   const status=form.elements.status.value;
   if(status==="more_information_required"){
    const requestForm=card.querySelector(".request-info-form");
    if(!requestForm||(!requestForm.elements.fields.value.trim()&&!requestForm.elements.requestPhoto.checked&&!requestForm.elements.requestVideo.checked&&!card.querySelector(".missing-answer-checkbox:checked"))||!requestForm.elements.message.value.trim())throw new Error("Complete the request explanation and add written information or select a media upload.");
    const fields=requestedFields(requestForm);
    if(!fields.length)throw new Error("Select at least one unanswered question or add a requested detail/upload.");
    await communications("request_info",{id:card.dataset.appId,message:requestForm.elements.message.value,fields});
   }else{await api("update",{id:card.dataset.appId,status,message:form.elements.message.value});}
  }
  else if(form.matches(".request-info-form")){const fields=requestedFields(form);if(!fields.length)throw new Error("Add written information or select Photo upload / Video upload.");await communications("request_info",{id:card.dataset.appId,message:form.elements.message.value,fields});}
  else if(form.matches(".appeal-decision-form")){await communications("appeal_decision",{id:card.dataset.appId,decision:form.elements.decision.value,message:form.elements.message.value});}
  else if(form.matches(".admin-message-form")){await communications("admin_message",{id:card.dataset.appId,message:form.elements.message.value});}
  form.reset();note.textContent="Saved successfully.";await loadApplications();
 }catch(error){note.textContent=error.message;note.classList.add("error");}
 finally{button.disabled=false;}
});
