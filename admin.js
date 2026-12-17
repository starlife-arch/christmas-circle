import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";
const $ = id => document.getElementById(id);
const safe = value => String(value ?? "").replace(/[&<>"\x27]/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "\x27":"&#39;" }[char]));
const labels = { submitted:"Submitted", under_review:"Under review", more_information_required:"More information required", shortlisted:"Shortlisted", selected:"Selected", not_selected:"Not selected" };
const statuses = Object.keys(labels);
let auth, activeUser = null;
const message = (id, text, error=false) => { const el=$(id); el.textContent=text; el.classList.toggle("error",error); };
try { auth = getAuth(initializeApp(firebaseConfig)); } catch (error) { message("admin-login-message","Administrator sign-in is unavailable.",true); $("admin-login-form").querySelector("button").disabled = true; }
async function api(action, values={}) {
 if (!activeUser) throw new Error("Please sign in again.");
 const token=await activeUser.getIdToken(true);
 const response=await fetch("/.netlify/functions/admin-applications",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action,...values})});
 const data=await response.json(); if(!response.ok) throw new Error(data.error||"The request could not be completed."); return data;
}
function render(applications) {
 const host=$("admin-list");
 if(!applications.length){host.innerHTML="<div class=\"empty-state\"><b>No applications yet.</b><p>New applications will appear here after the campaign is securely opened.</p></div>";return;}
 host.innerHTML=applications.map(app=>{
  const a=app.applicant||{};
  const media=(app.media||[]).map((item,index)=>"<button class=\"media-view\" type=\"button\" data-media-id=\""+safe(app.id)+"\" data-media-index=\""+index+"\">View "+(item.resourceType==="video"?"video":"photo")+" "+(index+1)+"</button>").join(" ");
  const options=statuses.map(status=>"<option value=\""+status+"\" "+(app.status===status?"selected":"")+">"+labels[status]+"</option>").join("");
  const history=(app.timeline||[]).map(item=>"<li><b>"+safe(item.title)+"</b><span>"+safe(item.message)+"</span><small>"+safe(item.dateLabel)+(item.actor?" · "+safe(item.actor):"")+"</small></li>").join("");
  return "<article class=\"admin-application\" data-app-id=\""+safe(app.id)+"\">"+
   "<div class=\"admin-app-head\"><div><small>APPLICATION REFERENCE</small><h2>"+safe(app.reference)+"</h2></div><span class=\"status-pill\">"+safe(labels[app.status]||app.status)+"</span></div>"+
   "<div class=\"admin-details\"><p><b>Applicant</b>"+safe(a.name)+"</p><p><b>Email</b>"+safe(a.email)+"</p><p><b>WhatsApp</b>"+safe(a.whatsapp)+"</p><p><b>Location</b>"+safe([a.city,a.country].filter(Boolean).join(", "))+"</p><p><b>Submitted</b>"+safe(app.submittedAt||"Date unavailable")+"</p><p><b>Contact preference</b>"+safe(a.contact)+"</p></div>"+
   "<div class=\"admin-story\"><h3>Friendship story</h3><p><b>When they met</b>"+safe(a.since)+"</p><p><b>How they became friends</b>"+safe(a.howBecameFriends)+"</p><p><b>How they stay in touch</b>"+safe(a.howStayInTouch)+"</p><p><b>Memorable experience</b>"+safe(a.memorableExperience)+"</p><p><b>Why considered</b>"+safe(a.whyConsider)+"</p><p><b>Photo context</b>"+safe(a.memoriesDescription)+"</p><p><b>Gift wish</b>"+safe(a.giftWish)+" — "+safe(a.giftReason)+"</p><p><b>Trip preferences</b>"+safe(a.tripPreferences)+"</p><p><b>Preferred payout channel</b>"+safe(a.payoutPreference)+"</p></div>"+
   "<div class=\"admin-media\"><b>Private uploads</b><div>"+(media||"No uploaded media")+"</div><div class=\"private-preview\" aria-live=\"polite\"></div></div>"+
   "<form class=\"admin-update-form\"><label>Application status<select name=\"status\">"+options+"</select></label><label>Message to applicant<textarea name=\"message\" rows=\"2\" maxlength=\"500\" required placeholder=\"Write a clear progress update…\"></textarea></label><button class=\"next\" type=\"submit\">Save update →</button><p class=\"auth-message\" role=\"status\"></p></form>"+
   "<details class=\"admin-history\"><summary>Review history</summary><ul>"+history+"</ul></details></article>";
 }).join("");
}
async function loadApplications(){message("admin-message","Loading applications…");try{const data=await api("list");render(data.applications||[]);message("admin-message",(data.applications||[]).length+" application(s) loaded.");}catch(error){message("admin-message",error.message,true);}}
$("admin-login-form").addEventListener("submit",async event=>{event.preventDefault();if(!auth)return;const button=event.currentTarget.querySelector("button");button.disabled=true;try{await signInWithEmailAndPassword(auth,$("admin-email").value.trim(),$("admin-password").value);}catch(error){message("admin-login-message",error.code==="auth/too-many-requests"?"Too many attempts. Please wait and try again.":"Sign-in failed. Check your details or administrator access.",true);}finally{button.disabled=false;}});
if (auth) onAuthStateChanged(auth,async user=>{$("admin-login").hidden=!!user;$("admin-dashboard").hidden=!user;activeUser=user;if(!user)return;try{const token=await user.getIdTokenResult(true);if(token.claims.admin!==true){await signOut(auth);message("admin-login-message","This account is not authorised for administrator access.",true);return;}$("admin-user").textContent=user.email||"Authorised administrator";await loadApplications();}catch(error){await signOut(auth);message("admin-login-message","Administrator access could not be verified.",true);}});
$("admin-refresh").addEventListener("click",loadApplications);
$("admin-signout").addEventListener("click",()=>signOut(auth));
$("admin-list").addEventListener("click",async event=>{const button=event.target.closest("[data-media-id]");if(!button)return;button.disabled=true;try{const data=await api("media",{id:button.dataset.mediaId,index:Number(button.dataset.mediaIndex)});const card=button.closest(".admin-application"),preview=card.querySelector(".private-preview"),isVideo=button.textContent.includes("video"),node=document.createElement(isVideo?"video":"img");node.src=data.url;if(isVideo){node.controls=true;node.preload="metadata";}else{node.alt="Private applicant upload";node.loading="lazy";}const wrap=document.createElement("div");wrap.className="private-media-item";wrap.appendChild(node);const expiry=document.createElement("small");expiry.textContent="Temporary private link · expires in five minutes";wrap.appendChild(expiry);preview.appendChild(wrap);}catch(error){message("admin-message",error.message,true);}finally{button.disabled=false;}});
$("admin-list").addEventListener("submit",async event=>{const form=event.target.closest(".admin-update-form");if(!form)return;event.preventDefault();const card=form.closest(".admin-application"),button=form.querySelector("button"),note=form.querySelector(".auth-message");button.disabled=true;note.textContent="Saving update…";try{await api("update",{id:card.dataset.appId,status:form.elements.status.value,message:form.elements.message.value});form.elements.message.value="";note.textContent="Update saved. The applicant dashboard will show the new status.";await loadApplications();}catch(error){note.textContent=error.message;note.classList.add("error");}finally{button.disabled=false;}});
