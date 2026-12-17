import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const message = (id, text, error=false) => { const el=document.getElementById(id); if(el){el.textContent=text;el.classList.toggle("error",error);} };
const authPanel=document.getElementById("auth-panel");
const dashboardPanel=document.getElementById("dashboard-panel");
const authForm=document.getElementById("auth-form");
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
   if(password!==confirmInput.value) throw new Error("Your passwords do not match.");
   if(!adultInput.checked) throw new Error("This campaign is for adults aged 18 and over.");
   const credential=await createUserWithEmailAndPassword(auth,email,password);
   await sendEmailVerification(credential.user);
   message("auth-message","Account created. A verification link has been sent to your email. Please verify it before applying.");
  }else{
   await signInWithEmailAndPassword(auth,email,password);
   message("auth-message","Signed in successfully.");
  }
 }catch(error){message("auth-message",error.message.startsWith("Your passwords")||error.message.startsWith("This campaign")?error.message:friendlyError(error),true);}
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
const labels={draft:"Draft",submitted:"Submitted",under_review:"Under review",more_information_required:"More information required",shortlisted:"Shortlisted",selected:"Selected",not_selected:"Not selected"};
function renderApplications(snapshot){
 const host=document.getElementById("application-list");
 if(snapshot.empty){host.innerHTML='<div class="empty-state"><b>No applications found</b><p>When you submit an application, its progress will appear here.</p></div>';return;}
 host.innerHTML=snapshot.docs.map(doc=>{
  const data=doc.data();const status=data.status||"submitted";const title=labels[status]||"Status update";
  const history=Array.isArray(data.timeline)?data.timeline:[];
  const latest=data.latestUpdate||"Your application has been received.";
  const steps=["submitted","under_review","shortlisted","selected"];
  const progress=status==="not_selected"?100:Math.max(1,steps.indexOf(status)+1)*25;
  return '<article class="application-card"><div class="application-card-head"><div><small>APPLICATION REFERENCE</small><h4>'+safeText(data.reference||doc.id)+'</h4></div><span class="status-pill">'+safeText(title)+'</span></div><div class="status-track"><i style="width:'+progress+'%"></i></div><p class="latest-update">'+safeText(latest)+'</p><div class="timeline">'+history.map(item=>'<div class="timeline-item"><b>'+safeText(item.title||"Update")+'</b><span>'+safeText(item.message||"")+'</span><small>'+safeText(item.dateLabel||"")+'</small></div>').join("")+'</div></article>';
 }).join("");
}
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
