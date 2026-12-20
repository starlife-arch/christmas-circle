(() => {
 const form=document.getElementById("application"); if(!form)return;
 const steps=[...document.querySelectorAll(".form-step")],tabs=[...document.querySelectorAll(".tabs span")];
 const count=document.getElementById("count"),progress=document.getElementById("progress"),back=document.getElementById("back"),next=document.getElementById("next");
 let current=0,busy=false;
 function show(n){current=Math.max(0,Math.min(n,steps.length-1));steps.forEach((s,i)=>s.classList.toggle("active",i===current));tabs.forEach((t,i)=>t.classList.toggle("active",i===current));count.textContent="STEP "+(current+1)+" OF "+steps.length;progress.style.width=((current+1)/steps.length*100)+"%";back.disabled=current===0;next.textContent=current===steps.length-1?"Submit application →":"Continue →";}
 function valid(){
  for(const f of steps[current].querySelectorAll("[required]")){
   if(f.type==="file"&&f.id==="photos"&&f.files.length<3){alert("Please upload at least three full-length photographs.");f.focus();return false;}
   if(f.type==="checkbox"&&!f.checked){f.focus();f.reportValidity();return false;}
   if(f.type!=="checkbox"&&f.type!=="file"&&!f.value.trim()){f.focus();f.reportValidity();return false;}
  }
  return true;
 }
 const setMessage=(text,error=false)=>{const el=document.getElementById("submission-message");if(el){el.textContent=text;el.classList.toggle("error",error);}};
 const filesFrom=id=>[...(document.getElementById(id)?.files||[])];
 async function uploadFile(file,purpose,token){
  const resourceType=file.type.startsWith("video/")?"video":"image";
  const signatureResponse=await fetch("/.netlify/functions/create-upload-signature",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({resourceType,purpose})});
  const signed=await signatureResponse.json();
  if(!signatureResponse.ok)throw new Error(signed.error||"A secure upload could not be prepared.");
  if(file.size>signed.maxBytes)throw new Error(file.name+" is larger than the allowed file size.");
  const data=new FormData();
  data.append("file",file);data.append("api_key",signed.apiKey);data.append("timestamp",String(signed.timestamp));data.append("folder",signed.folder);data.append("type",signed.type);data.append("allowed_formats",signed.allowedFormats.join(","));data.append("signature",signed.signature);
  const response=await fetch("https://api.cloudinary.com/v1_1/"+encodeURIComponent(signed.cloudName)+"/"+resourceType+"/upload",{method:"POST",body:data});
  const result=await response.json();
  if(!response.ok)throw new Error("An upload failed. Please check the file and try again.");
  return {publicId:result.public_id,resourceType,purpose};
 }
 function celebrateSubmission(){
  const layer=document.createElement("div");layer.className="christmas-celebration";layer.setAttribute("role","status");layer.setAttribute("aria-label","Christmas celebration");
  layer.innerHTML="<div class=\"christmas-celebration-card\"><span aria-hidden=\"true\">✦ ❄ ✧</span><strong>Application received!</strong><small>Wishing you a little Christmas magic.</small></div>";
  document.body.appendChild(layer);requestAnimationFrame(()=>layer.classList.add("is-visible"));setTimeout(()=>{layer.classList.remove("is-visible");setTimeout(()=>layer.remove(),500);},4200);
 }
 async function submitApplication(){
  const bridge=window.christmasCircleAuth,user=bridge?.getCurrentUser?.();
  if(!user){setMessage("Please create an account or sign in before submitting.",true);document.getElementById("account")?.scrollIntoView({behavior:"smooth"});return;}
  try{await user.reload();}catch(error){setMessage("We could not refresh your account status. Please sign in again and retry.",true);return;}
  if(!user.emailVerified){setMessage("Please verify your email address before submitting.",true);document.getElementById("account")?.scrollIntoView({behavior:"smooth"});return;}
  const requiredPhotos=filesFrom("photos"),extraPhotos=filesFrom("additional-photos"),videos=filesFrom("friendship-video");
  const allFiles=[...requiredPhotos,...extraPhotos,...videos];
  if(requiredPhotos.length<3||requiredPhotos.length>12){setMessage("Please upload between three and twelve full-length photographs.",true);show(2);return;}
  if(allFiles.length>20){setMessage("You can upload up to 20 files in total.",true);show(2);return;}
  if(allFiles.some(file=>!file.type.startsWith("image/")&&!file.type.startsWith("video/"))){setMessage("Only supported image and video files can be uploaded.",true);return;}
  if(allFiles.some(file=>file.type.startsWith("image/")&&!["image/jpeg","image/png","image/webp"].includes(file.type))||videos.some(file=>!["video/mp4","video/quicktime","video/webm"].includes(file.type))){setMessage("Please use JPG, PNG or WebP photos and MP4, MOV or WebM video.",true);return;}
  busy=true;next.disabled=true;back.disabled=true;
  try{
   const token=await user.getIdToken(true),media=[];
   for(let i=0;i<requiredPhotos.length;i++){setMessage("Uploading required photograph "+(i+1)+" of "+requiredPhotos.length+"…");media.push(await uploadFile(requiredPhotos[i],"required-photo",token));}
   for(const file of extraPhotos){setMessage("Uploading additional photographs…");media.push(await uploadFile(file,"optional",token));}
   for(const file of videos){setMessage("Uploading friendship video…");media.push(await uploadFile(file,"optional",token));}
   const value=name=>form.elements.namedItem(name)?.value?.trim()||"";
   const payload={
    name:value("name"),email:user.email||"",country:value("country"),whatsapp:value("whatsapp"),city:value("city"),contact:value("contact"),
    since:value("since"),howBecameFriends:value("howBecameFriends"),howStayInTouch:value("howStayInTouch"),
    memorableExperience:value("memorableExperience"),whyConsider:value("whyConsider"),memoriesDescription:value("memoriesDescription"),
    giftWish:value("giftWish"),giftReason:value("giftReason"),tripPreferences:value("tripPreferences"),payoutPreference:value("payoutPreference"),
    dateVaultAwareness:value("dateVaultAwareness"),dateVaultDiscovery:value("dateVaultDiscovery"),dateVaultMembership:value("dateVaultMembership"),
    adultConfirmed:document.getElementById("adult-confirm").checked,
    mediaPermissionConfirmed:document.getElementById("full-length-confirm").checked,
    privacyAccepted:document.getElementById("privacy-accepted").checked&&document.getElementById("truth-confirm").checked,
    media
   };
   setMessage("Sending your application securely…");
   const response=await fetch("/.netlify/functions/submit-application",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||"Your application could not be submitted.");
   setMessage("Application submitted successfully. Your reference is "+result.reference+". Your dashboard will show its progress.");
   celebrateSubmission();
   form.reset();show(0);document.getElementById("account")?.scrollIntoView({behavior:"smooth"});
   window.dispatchEvent(new CustomEvent("christmas-circle-application-submitted"));
  }catch(error){setMessage(error.message||"We could not submit your application. Please try again.",true);}
  finally{busy=false;next.disabled=false;back.disabled=current===0;}
 }
 back.addEventListener("click",()=>{if(!busy)show(current-1);});
 next.addEventListener("click",()=>{if(busy)return;if(current<steps.length-1){if(valid())show(current+1);}else if(valid())submitApplication();});
 tabs.forEach((t,i)=>t.addEventListener("click",()=>{if(!busy&&i<=current)show(i);}));
 form.addEventListener("submit",e=>e.preventDefault());
 show(0);
})();
