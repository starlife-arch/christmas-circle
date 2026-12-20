import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const message = (id, text, error=false) => { const el=document.getElementById(id); if(el){el.textContent=text;el.classList.toggle("error",error);} };
const authPanel=document.getElementById("auth-panel");
const dashboardPanel=document.getElementById("dashboard-panel");
const authForm=document.getElementById("auth-form");
const nameWrap=document.getElementById("auth-name-wrap");
const nameInput=document.getElementById("auth-name");
const emailInput=document.getElementById("auth-email");
const passwordInput=document.getElementById("auth-password");
const confirmWrap=document.getElementById("confirm-password-wrap");
const confirmInput=document.getElementById("auth-confirm-password");
const adultWrap=document.getElementById("adult-confirm-wrap");
const adultInput=document.getElementById("auth-adult-confirm");
const submitButton=document.getElementById("auth-submit");
const resetButton=document.getElementById("reset-password");
const modeButtons=[...document.querySelectorAll("[data-auth-mode]")];
let mode="signin";
let auth,db,unsubscribeApplications=null;

function setMode(next){
 mode=next;
 modeButtons.forEach(button=>button.classList.toggle("active",button.dataset.authMode===mode));
 nameWrap.hidden=mode!=="signup";
 nameInput.required=mode==="signup";
 confirmWrap.hidden=mode!=="signup";
 adultWrap.hidden=mode!=="signup";
 confirmInput.required=mode==="signup";
 adultInput.required=mode==="signup";
 passwordInput.autocomplete=mode==="signup"?"new-password":"current-password";
 submitButton.textContent=mode==="signup"?"Create account →":"Sign in →";
 resetButton.hidden=mode==="signup";
 message("auth-message","");
}
modeButtons.forEach(button=>button.addEventListener("click",()=>setMode(button.dataset.authMode)));

document.querySelectorAll("[data-password-toggle]").forEach(button=>{
 button.addEventListener("click",()=>{
  const input=document.getElementById(button.dataset.passwordToggle);
  if(!input)return;
  const reveal=input.type==="password";
  input.type=reveal?"text":"password";
  button.textContent=reveal?"Hide":"Show";
  button.setAttribute("aria-label",reveal?"Hide password":"Show password");
  button.setAttribute("aria-pressed",String(reveal));
 });
});

function friendlyError(error){
 const known={
 "auth/email-already-in-use":"An account already exists for this email. Please sign in.",
 "auth/invalid-email":"Enter a valid email address.",
 "auth/weak-password":"Choose a stronger password with at least 8 characters.",
 "auth/invalid-credential":"Email or password is incorrect.",
 "auth/user-not-found":"No account was found for that email.",
 "auth/too-many-requests":"Too many attempts. Please wait and try again.",
 "auth/network-request-failed":"Network problem. Check your connection and try again."
 };
 return known[error.code]||"We could not complete that request. Please try again.";
}
authForm.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!auth){message("auth-message","Account services are not configured yet.",true);return;}
 const email=emailInput.value.trim();
 const password=passwordInput.value;
 submitButton.disabled=true;
 try{
  if(mode==="signup"){
   const fullName=nameInput.value.trim().replace(/\s+/g," ");
   if(fullName.length<2) throw new Error("Please enter your full name.");
   if(password!==confirmInput.value) throw new Error("Your passwords do not match.");
   if(!adultInput.checked) throw new Error("This campaign is for adults aged 18 and over.");
   const credential=await createUserWithEmailAndPassword(auth,email,password);
   await updateProfile(credential.user,{displayName:fullName});
   await sendEmailVerification(credential.user);
   try {
    const token = await credential.user.getIdToken();
    await fetch("/.netlify/functions/communications", { method:"POST", headers:{"Content-Type":"application/json","Authorization":"Bearer "+token}, body:JSON.stringify({action:"account_created"}) });
   } catch (notificationError) { console.warn("Account notification could not be sent."); }
   message("auth-message","Account created. A verification link has been sent to your email. Please verify it before applying.");
  }else{
   await signInWithEmailAndPassword(auth,email,password);
   message("auth-message","Signed in successfully.");
  }
 }catch(error){message("auth-message",["Your passwords","This campaign","Please enter your full name"].some(prefix=>error.message.startsWith(prefix))?error.message:friendlyError(error),true);}
 finally{submitButton.disabled=false;}
});
resetButton.addEventListener("click",async()=>{
 if(!auth){message("auth-message","Account services are not configured yet.",true);return;}
 if(!emailInput.value.trim()){message("auth-message","Enter your email address first, then choose Forgot password.",true);return;}
 try{await sendPasswordResetEmail(auth,emailInput.value.trim());message("auth-message","If an account exists for that email, a password-reset link will be sent.");}
 catch(error){message("auth-message",friendlyError(error),true);}
});
document.getElementById("sign-out").addEventListener("click",()=>auth&&signOut(auth));
document.getElementById("resend-verification").addEventListener("click",async()=>{
 const user=auth?.currentUser;if(!user)return;
 try{await sendEmailVerification(user);message("dashboard-message","A new verification email has been sent.");}
 catch(error){message("dashboard-message",friendlyError(error),true);}
});
function safeText(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
const labels={draft:"Draft",submitted:"Submitted",under_review:"Under review",more_information_required:"More information required",information_received:"Information received",shortlisted:"Shortlisted",selected:"Selected",not_selected:"Not selected",appeal_submitted:"Appeal submitted",appeal_accepted:"Appeal accepted",appeal_declined:"Appeal declined"};
async function communication(user, action, values={}) {
 const token=await user.getIdToken();
 const response=await fetch("/.netlify/functions/communications",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action,...values})});
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||"This request could not be completed.");
 return data;
}
function renderApplications(snapshot){
 const host=document.getElementById("application-list");
 if(snapshot.empty){host.innerHTML='<div class="empty-state"><b>No applications found</b><p>When you submit an application, its progress will appear here.</p></div>';return;}
 host.innerHTML=snapshot.docs.map(doc=>{
  const data=doc.data(), id=safeText(doc.id), status=data.status||"submitted", title=labels[status]||"Status update";
  const history=Array.isArray(data.timeline)?data.timeline:[];
  const latest=data.latestUpdate||"Your application has been received.";
  const steps=["submitted","under_review","shortlisted","selected"];
  const progress=status==="not_selected"?100:Math.max(1,steps.indexOf(status)+1)*25;
  const request=data.requestedInfo;
  const applicant=data.applicant||{};
  const savedAnswers=Object.entries(applicant).filter(([key,value])=>typeof value==="string"&&value.trim()).map(([key,value])=>'<p class="locked-answer"><b>'+safeText(key.replace(/([A-Z])/g," $1"))+'</b><span>'+safeText(value)+'</span></p>').join("");
  const requestForm=status==="more_information_required"&&request&&!request.response?
   '<section class="communication-panel follow-up-form"><div class="eyebrow">ACTION REQUIRED</div><h4>Complete the missing answers</h4><p>'+safeText(request.message)+'</p><p>Your previously completed answers are preserved below and cannot be edited in this request. Only the selected unanswered questions are open for you to complete.</p><div class="saved-answers"><h4>Already saved answers · read only</h4>'+(savedAnswers||'<p>No previous written answers were saved.</p>')+'</div><form data-submit-info>'+((request.fields||[]).map(field=>'<label>'+safeText(field.label)+(field.required?' *':'')+(field.type==="textarea"?'<textarea name="'+safeText(field.id)+'" rows="3" maxlength="'+(field.sourceKey?10000:2000)+'" '+(field.required?'required':'')+'></textarea>':field.type==="file"?'<input type="file" name="'+safeText(field.id)+'" data-media-type="'+safeText(field.mediaType||"image")+'" accept="'+(field.mediaType==="video"?"video/mp4,video/quicktime,video/webm":"image/jpeg,image/png,image/webp")+'" '+(field.mediaType==="image"?'multiple':'')+' '+(field.required?'required':'')+'>':'<input name="'+safeText(field.id)+'" '+(field.required?'required':'')+'>')+'</label>').join(""))+'<button class="next" type="submit">Resubmit application →</button><p class="auth-message" role="status"></p></form></section>' : "";
  const appealForm=status==="not_selected"&&!data.appeal?
   '<section class="communication-panel"><h4>Appeal this decision</h4><p>You may submit one appeal explaining why you would like the decision reconsidered.</p><form data-appeal><label>Your appeal<textarea name="message" rows="4" maxlength="2000" required></textarea></label><button class="next" type="submit">Submit my one appeal</button><p class="auth-message" role="status"></p></form></section>' : "";
  const appealStatus=data.appeal?'<section class="communication-panel"><h4>Appeal status</h4><p>'+safeText(data.appeal.decisionMessage|| (data.appeal.decision?"Your appeal has been reviewed.":"Your one-time appeal has been received and is awaiting review."))+'</p></section>':"";
  const responseInfo=request?.response?'<section class="communication-panel"><h4>Additional information submitted</h4><p>Your requested information has been sent to the administrator.</p></section>':"";
  return '<article class="application-card" data-application-id="'+id+'"><div class="application-card-head"><div><small>APPLICATION REFERENCE</small><h4>'+safeText(data.reference||doc.id)+'</h4></div><span class="status-pill">'+safeText(title)+'</span></div><div class="status-track"><i style="width:'+progress+'%"></i></div><p class="latest-update">'+safeText(latest)+'</p><div class="timeline">'+history.map(item=>'<div class="timeline-item"><b>'+safeText(item.title||"Update")+'</b><span>'+safeText(item.message||"")+'</span><small>'+safeText(item.dateLabel||"")+'</small></div>').join("")+'</div>'+requestForm+responseInfo+appealForm+appealStatus+'<section class="communication-panel"><h4>Private messages with the campaign team</h4><div class="message-thread" data-message-thread>Loading messages…</div><form data-send-message><label>Write a message<textarea name="message" rows="2" maxlength="2000" required></textarea></label><button class="next" type="submit">Send message</button><p class="auth-message" role="status"></p></form></section></article>';
 }).join("");
 const user=auth?.currentUser;
 if(user) host.querySelectorAll("[data-application-id]").forEach(card=>loadMessages(user,card));
}
async function loadMessages(user, card){
 const thread=card.querySelector("[data-message-thread]");
 try{
  const data=await communication(user,"list_messages");
  if(!data.chatEnabled){thread.textContent="Messaging has been disabled by the administrator.";card.querySelector("[data-send-message]").hidden=true;return;}
  thread.innerHTML=(data.messages||[]).map(item=>'<p class="message-bubble '+(item.sender==="applicant"?"mine":"")+'"><b>'+safeText(item.sender==="admin"?"Campaign team":"You")+'</b><span>'+safeText(item.text)+'</span><small>'+safeText(item.createdAt||"")+'</small></p>').join("")||"<p>No messages yet. You can send a private message to the campaign team here.</p>";
 }catch(error){thread.textContent=error.message;}
}
async function uploadRequestedFile(file,user,fieldId){
 const token=await user.getIdToken(),resourceType=file.type.startsWith("video/")?"video":"image";
 const signatureResponse=await fetch("/.netlify/functions/create-upload-signature",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({resourceType,purpose:"additional-info"})});
 const signed=await signatureResponse.json();if(!signatureResponse.ok)throw new Error(signed.error||"A secure upload could not be prepared.");
 if(file.size>signed.maxBytes)throw new Error(file.name+" is larger than the allowed file size.");
 const data=new FormData();data.append("file",file);data.append("api_key",signed.apiKey);data.append("timestamp",String(signed.timestamp));data.append("folder",signed.folder);data.append("type",signed.type);data.append("allowed_formats",signed.allowedFormats.join(","));data.append("signature",signed.signature);
 const uploaded=await fetch("https://api.cloudinary.com/v1_1/"+encodeURIComponent(signed.cloudName)+"/"+resourceType+"/upload",{method:"POST",body:data});
 const result=await uploaded.json();if(!uploaded.ok)throw new Error("An additional file could not be uploaded.");
 return {fieldId,publicId:result.public_id,resourceType};
}
document.getElementById("application-list").addEventListener("submit",async event=>{
 const form=event.target.closest("form");if(!form)return;
 event.preventDefault();const card=form.closest("[data-application-id]"),note=form.querySelector(".auth-message"),button=form.querySelector("button");
 button.disabled=true;note.textContent="Sending…";
 try{
  let action,values={};
  if(form.matches("[data-send-message]")){action="send_message";values.message=form.elements.message.value;}
  else if(form.matches("[data-appeal]")){action="appeal";values.message=form.elements.message.value;}
  else if(form.matches("[data-submit-info]")){
   action="submit_info";values.answers={};values.media=[];
   for(const field of [...form.elements].filter(el=>el.name)){
    if(field.type==="file"){for(const file of [...(field.files||[])])values.media.push(await uploadRequestedFile(file,auth.currentUser,field.name));}
    else values.answers[field.name]=field.value;
   }
  }
  else return;
  await communication(auth.currentUser,action,values);
  note.textContent="Submitted successfully.";
  if(form.matches("[data-send-message]"))form.reset();
  if(form.matches("[data-submit-info]"))note.textContent="Your additional information has been submitted. The campaign team has been notified.";
  const q=query(collection(db,"applications"),where("applicantUid","==",auth.currentUser.uid));
  // Firestore listener refreshes the card; reload the message thread immediately as well.
  if(form.matches("[data-send-message]"))await loadMessages(auth.currentUser,card);
 }catch(error){note.textContent=error.message;note.classList.add("error");}
 finally{button.disabled=false;}
});
function watchApplications(user){
 if(unsubscribeApplications)unsubscribeApplications();
 const q=query(collection(db,"applications"),where("applicantUid","==",user.uid));
 unsubscribeApplications=onSnapshot(q,renderApplications,error=>message("dashboard-message","We could not load your applications. Please try again later.",true));
}
try{
 if(!firebaseConfig||!firebaseConfig.apiKey||!firebaseConfig.projectId||firebaseConfig.apiKey==="REPLACE_WITH_FIREBASE_WEB_API_KEY"){
  throw new Error("Firebase web configuration is missing. Add the project's web app settings to firebase-config.js.");
 }
 const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);
 window.christmasCircleAuth={getCurrentUser:()=>auth?.currentUser||null};
 window.dispatchEvent(new Event("christmas-circle-auth-ready"));
 onAuthStateChanged(auth,user=>{
  if(unsubscribeApplications){unsubscribeApplications();unsubscribeApplications=null;}
  authPanel.hidden=!!user;dashboardPanel.hidden=!user;
  if(!user)return;
  document.getElementById("signed-in-email").textContent=user.email||"";
  document.getElementById("verification-notice").hidden=!!user.emailVerified;
  watchApplications(user);
 });
}catch(error){
 authPanel.hidden=false;dashboardPanel.hidden=true;
 message("auth-message",error.message,true);
 submitButton.disabled=true;resetButton.disabled=true;
}
setMode("signin");
