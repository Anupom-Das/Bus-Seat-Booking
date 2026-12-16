document.addEventListener("DOMContentLoaded", () => {
  const $=id=>document.getElementById(id);
  const loginView=$("loginView"), dashboard=$("dashboardView");
  let rows=[], listeners=[];
  if (window.CAMPUSRIDE_CONFIG_ERROR) { $("loginError").textContent=window.CAMPUSRIDE_CONFIG_ERROR; return; }
  if (!window.CAMPUSRIDE_FIREBASE_READY) {
    const s=document.createElement("script");s.src="firebase-init.js";s.onload=init;document.body.appendChild(s);
  } else init();

  function init() {
    if (!window.CAMPUSRIDE_FIREBASE_READY) {$("loginError").textContent=window.CAMPUSRIDE_CONFIG_ERROR||"Firebase is not configured.";return;}
    crAuth.onAuthStateChanged(async user=>{
      if (!user || user.isAnonymous) { showLogin(); return; }
      try {
        const snap=await crDb.ref("admins/"+user.uid).once("value");
        if (snap.val()!==true) { await crAuth.signOut(); $("loginError").textContent="This account is not registered as an administrator.";showLogin();return; }
        showDashboard(); subscribe();
      } catch(e) { $("loginError").textContent="Admin access check failed: "+e.message;showLogin(); }
    });
  }
  $("loginForm").addEventListener("submit",async e=>{
    e.preventDefault();$("loginError").textContent="";
    try { await crAuth.signInWithEmailAndPassword($("adminEmail").value.trim(),$("adminPassword").value); }
    catch(err){$("loginError").textContent=err.code==="auth/invalid-credential"?"Email or password is incorrect.":err.message;}
  });
  $("logoutBtn").onclick=()=>crAuth.signOut();
  function showLogin(){loginView.classList.remove("hidden");dashboard.classList.add("hidden");}
  function showDashboard(){loginView.classList.add("hidden");dashboard.classList.remove("hidden");}
  function subscribe(){
    [1,2,3].forEach(bus=>{
      const ref=crDb.ref("bookings/"+bus), cb=snap=>{
        const data=snap.val()||{};
        rows=rows.filter(r=>String(r.bus)!==String(bus));
        Object.entries(data).forEach(([seat,d])=>rows.push({bus:String(bus),seat,...d}));
        render();
      };
      ref.on("value",cb,err=>$("adminStatus").textContent="Database error: "+err.message);
      listeners.push({ref,cb});
    });
  }
  function render(){
    $("totalCount").textContent=rows.length;
    [1,2,3].forEach(n=>$("bus"+n+"Count").textContent=rows.filter(r=>r.bus===String(n)).length);
    const q=$("searchBookings").value.toLowerCase(), filter=$("filterBus").value;
    const visible=rows.filter(r=>(filter==="all"||r.bus===filter)&&[r.name,r.seat,r.dept,r.batch,r.mobile].some(v=>String(v||"").toLowerCase().includes(q))).sort((a,b)=>String(b.bookedAt).localeCompare(String(a.bookedAt)));
    const body=$("bookingRows");body.innerHTML="";
    if(!visible.length){body.innerHTML='<tr><td colspan="7" class="empty-cell">No matching bookings found.</td></tr>';return;}
    visible.forEach(r=>{
      const tr=document.createElement("tr");
      const vals=[`Bus ${r.bus} / ${r.seat}`,r.name,r.dept,r.batch,r.mobile,new Date(r.bookedAt).toLocaleString()];
      vals.forEach(v=>{const td=document.createElement("td");td.textContent=v||"—";tr.appendChild(td);});
      const td=document.createElement("td"),btn=document.createElement("button");btn.className="danger-btn";btn.textContent="Cancel";
      btn.onclick=()=>cancelBooking(r);td.appendChild(btn);tr.appendChild(td);body.appendChild(tr);
    });
  }
  async function cancelBooking(r){
    if(!confirm(`Cancel Bus ${r.bus}, seat ${r.seat}?`))return;
    try{
      const updates={};updates[`bookings/${r.bus}/${r.seat}`]=null;updates[`seatStatus/${r.bus}/${r.seat}`]=null;
      await crDb.ref().update(updates);$("adminStatus").textContent=`Bus ${r.bus} seat ${r.seat} cancelled.`;
    }catch(e){$("adminStatus").textContent="Cancel failed: "+e.message;}
  }
  $("searchBookings").addEventListener("input",render);$("filterBus").addEventListener("change",render);
  $("exportCsv").onclick=()=>{
    const q=$("searchBookings").value.toLowerCase(),f=$("filterBus").value;
    const data=rows.filter(r=>(f==="all"||r.bus===f)&&[r.name,r.seat,r.dept,r.batch,r.mobile].some(v=>String(v||"").toLowerCase().includes(q)));
    const cols=["Bus","Seat","Name","Department","Batch","Mobile","Booked At"];
    const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    const csv=[cols,...data.map(r=>[r.bus,r.seat,r.name,r.dept,r.batch,r.mobile,r.bookedAt])].map(row=>row.map(quote).join(",")).join("\r\n");
    const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="CampusRide-bookings.csv";a.click();URL.revokeObjectURL(url);
  };
});