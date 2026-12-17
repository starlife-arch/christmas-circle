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
  const media=(app.media||[]).map((item,index)=>"<button class=\"media-view\" type=\"button\" data-media-id=\""+safe(app.id)+"\" data-media-index=\""+index+"\">View "+(item.resourceType==="video"?"video":"photo")+" "+(index+1)+"</button>").join(" ");
  const options=[...new Set([app.status,...statuses])].map(status=>"<option value=\""+status+"\" "+(app.status===status?"selected":"")+">"+(labels[status]||status)+"</option>").join("");
  const history=(app.timeline||[]).map(item=>"<li><b>"+safe(item.title)+"</b><span>"+safe(item.message)+"</span><small>"+safe(item.dateLabel)+(item.actor?" · "+safe(item.actor):"")+"</small></li>").join("");
  return "<article class=\"admin-application\" data-app-id=\""+safe(app.id)+"\">"+
   "<div class=\"admin-app-head\"><div><small>APPLICATION REFERENCE</small><h2>"+safe(app.reference)+"</h2></div><span class=\"status-pill\">"+safe(labels[app.status]||app.status)+"</span></div>"+
   "<div class=\"admin-details\"><p><b>Applicant</b>"+safe(a.name)+"</p><p><b>Email</b>"+safe(a.email)+"</p><p><b>WhatsApp</b>"+safe(a.whatsapp)+"</p><p><b>Location</b>"+safe([a.city,a.country].filter(Boolean).join(", "))+"</p><p><b>Submitted</b>"+safe(app.submittedAt||"Date unavailable")+"</p><p><b>Contact preference</b>"+safe(a.contact)+"</p></div>"+
   "<div class=\"admin-story\"><h3>Friendship story</h3><p><b>When they met</b>"+safe(a.since)+"</p><p><b>How they became friends</b>"+safe(a.howBecameFriends)+"</p><p><b>How they stay in touch</b>"+safe(a.howStayInTouch)+"</p><p><b>Memorable experience</b>"+safe(a.memorableExperience)+"</p><p><b>Why considered</b>"+safe(a.whyConsider)+"</p><p><b>Photo context</b>"+safe(a.memoriesDescription)+"</p><p><b>Gift wish</b>"+safe(a.giftWish)+" — "+safe(a.giftReason)+"</p><p><b>Trip preferences</b>"+safe(a.tripPreferences)+"</p><p><b>Preferred payout channel</b>"+safe(a.payoutPreference)+"</p></div>"+
   "<div class=\"admin-media\"><b>Private uploads</b><div>"+(media||"No uploaded media")+"</div><div class=\"private-preview\" aria-live=\"polite\"></div></div>"+
   "<form class=\"admin-update-form\"><label>Application status<select name=\"status\">"+options+"</select></label><label>Message to applicant<textarea name=\"message\" rows=\"2\" maxlength=\"500\" required placeholder=\"Write a clear progress update…\"></textarea></label><button class=\"next\" type=\"submit\">Save update →</button><p class=\"auth-message\" role=\"status\"></p></form>"+
   (app.requestedInfo?.response?"<section class=\"communication-panel\"><h3>Additional information received</h3>"+Object.entries(app.requestedInfo.response.answers||{}).map(([key,value])=>"<p><b>"+safe(key)+"</b>: "+safe(value)+"</p>").join("")+"<p>Additional media uploaded: "+((app.requestedInfo.response.media||[]).length)+"</p></section>":"")+
   "<section class=\"admin-communications\"><h3>Request additional information</h3><form class=\"request-info-form\" hidden><label>Explain exactly what is needed<textarea name=\"message\" maxlength=\"1500\" required placeholder=\"Explain why more information is needed and what the applicant should provide.\"></textarea></label><label>Requested written information <small>Optional · one item per line</small><textarea name=\"fields\" rows=\"3\" placeholder=\"For example: Explain what detail is missing\"></textarea></label><fieldset class=\"requested-upload-options\"><legend>Also request uploads</legend><label><input type=\"checkbox\" name=\"requestPhoto\"> Photo upload</label><label><input type=\"checkbox\" name=\"requestVideo\"> Video upload</label><small>Selected upload controls will appear in the applicant’s follow-up form.</small></fieldset><button class=\"next\" type=\"submit\">Send information request</button><p class=\"auth-message\" role=\"status\"></p></form>"+
   (app.appeal?"<h3>Appeal submitted</h3><p>"+safe(app.appeal.message)+"</p>"+(app.appeal.decision?"<p>Decision: "+safe(app.appeal.decision)+"</p>":"<form class=\"appeal-decision-form\"><label>Decision<select name=\"decision\"><option value=\"accepted\">Accept appeal</option><option value=\"declined\">Decline appeal</option></select></label><label>Message to applicant<textarea name=\"message\" required maxlength=\"1000\"></textarea></label><button class=\"next\" type=\"submit\">Save appeal decision</button><p class=\"auth-message\" role=\"status\"></p></form>"):"")+
   "<h3>Private messages</h3><div class=\"admin-message-thread\" data-admin-thread>Loading messages…</div><form class=\"admin-message-form\"><label>Reply to applicant<textarea name=\"message\" rows=\"2\" maxlength=\"2000\" required></textarea></label><button class=\"next\" type=\"submit\">Send reply</button><p class=\"auth-message\" role=\"status\"></p></form></section>"+
   "<details class=\"admin-history\"><summary>Review history</summary><ul>"+history+"</ul></details></article>";
 }).join("");
}
function requestedFields(form){
 const fields=requestedFields(form);if(!fields.length)throw new Error("Add written information or select Photo upload / Video upload.");await communications("request_info",{id:card.dataset.appId,message:form.elements.message.value,fields});
   }else{await api("update",{id:card.dataset.appId,status,message:form.elements.message.value});}
  }
  else if(form.matches(".request-info-form")){const fields=form.elements.fields.value.split("\n").map(value=>value.trim()).filter(Boolean).map(line=>{const match=line.match(/^(Photo|Video):\s*(.+)$/i);return match?{label:match[2],required:true,type:"file",mediaType:match[1].toLowerCase()==="video"?"video":"image"}:{label:line,required:true,type:"textarea"};});await communications("request_info",{id:card.dataset.appId,message:form.elements.message.value,fields});}
  else if(form.matches(".appeal-decision-form")){await communications("appeal_decision",{id:card.dataset.appId,decision:form.elements.decision.value,message:form.elements.message.value});}
  else if(form.matches(".admin-message-form")){await communications("admin_message",{id:card.dataset.appId,message:form.elements.message.value});}
  form.reset();note.textContent="Saved successfully.";await loadApplications();
 }catch(error){note.textContent=error.message;note.classList.add("error");}
 finally{button.disabled=false;}
});
