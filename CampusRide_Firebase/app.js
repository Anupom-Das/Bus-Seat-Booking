document.addEventListener("DOMContentLoaded", async () => {
  const $ = id => document.getElementById(id);
  const banner = $("connectionBanner"), grid = $("seatGrid"), form = $("bookingForm");
  const busNames = {"1":"Bus One","2":"Bus Two","3":"Bus Three"};
  const seatIds = ["A0", ...Array.from({length:10},(_,r)=>Array.from({length:4},(_,c)=>String.fromCharCode(65+r)+(c+1))).flat(), ...["K1","K2","K3","K4","K5"]];
  let currentBus = "1", selectedSeat = null, occupied = {}, latestTicket = null, seatListener = null;
  const myKey = "campusride_my_booking_ids_v1";

  function showBanner(message, type="info") {
    banner.textContent = message; banner.className = "notice " + type;
  }
  function configError() {
    if (window.CAMPUSRIDE_CONFIG_ERROR) { showBanner(window.CAMPUSRIDE_CONFIG_ERROR, "error"); return true; }
    return false;
  }
  if (configError()) return;
  if (!window.CAMPUSRIDE_FIREBASE_READY) {
    const s = document.createElement("script"); s.src = "firebase-init.js";
    s.onload = start; document.body.appendChild(s);
  } else start();

  async function start() {
    if (configError() || !window.CAMPUSRIDE_FIREBASE_READY) return;
    try {
      await crAuth.signInAnonymously();
      showBanner("Connected — live seat availability is active.", "success");
      document.querySelectorAll(".bus-choice").forEach(btn => btn.addEventListener("click", () => {
        document.querySelectorAll(".bus-choice").forEach(b=>b.classList.toggle("active", b===btn));
        currentBus = btn.dataset.bus; selectedSeat = null; updateSelection(); listenSeats();
      }));
      listenSeats(); renderMyBookings();
    } catch (e) {
      showBanner("Could not connect: " + friendlyError(e), "error");
    }
  }

  function listenSeats() {
    if (seatListener) crDb.ref("seatStatus/"+currentBus).off("value", seatListener);
    const ref = crDb.ref("seatStatus/"+currentBus);
    seatListener = snap => {
      occupied = snap.val() || {};
      if (selectedSeat && occupied[selectedSeat]) selectedSeat = null;
      drawSeats(); updateSelection();
    };
    ref.on("value", seatListener, err => showBanner("Database read failed: "+friendlyError(err), "error"));
    $("selectedBus").textContent = busNames[currentBus];
  }
  function drawSeats() {
    grid.innerHTML = "";
    const rows = [["A0"], ...Array.from({length:10},(_,r)=>Array.from({length:4},(_,c)=>String.fromCharCode(65+r)+(c+1))), ["K1","K2","K3","K4","K5"]];
    rows.forEach((row, idx) => {
      const line = document.createElement("div"); line.className = "seat-row";
      if (idx > 0 && idx < 11) {
        const left = document.createElement("div"); left.className="seat-pair";
        const right = document.createElement("div"); right.className="seat-pair";
        row.forEach((seat,i)=>(i<2?left:right).appendChild(makeSeat(seat)));
        line.append(left, document.createElement("span"), right);
      } else {
        row.forEach(seat=>line.appendChild(makeSeat(seat)));
      }
      grid.appendChild(line);
    });
  }
  function makeSeat(seat) {
    const b = document.createElement("button");
    const isBooked = !!occupied[seat];
    b.type="button"; b.className="seat "+(isBooked?"booked":selectedSeat===seat?"selected":"available");
    b.textContent=seat; b.title=isBooked?"Already booked":"Select "+seat; b.disabled=isBooked;
    b.addEventListener("click",()=>{selectedSeat=seat;drawSeats();updateSelection();});
    return b;
  }
  function updateSelection() {
    $("selectedSeat").textContent = selectedSeat || "No seat selected";
    $("selectedBus").textContent = busNames[currentBus];
    $("bookBtn").disabled = !selectedSeat;
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!selectedSeat) return;
    const data = {
      name: $("fullName").value.trim(), dept: $("department").value.trim(),
      batch: $("batch").value.trim(), mobile: $("mobile").value.trim(),
      bookedAt: new Date().toISOString(), uid: crAuth.currentUser.uid
    };
    if (!data.name || !data.dept || !data.batch || !data.mobile) return;
    const bus = currentBus, seat = selectedSeat, btn = $("bookBtn");
    btn.disabled=true; btn.textContent="Confirming…";
    try {
      // First reserve the public seat atomically. Only the first client can create it.
      const statusRef = crDb.ref(`seatStatus/${bus}/${seat}`);
      const result = await statusRef.transaction(current => current === null ? true : undefined, undefined, false);
      if (!result.committed) throw new Error("This seat has just been booked. Please choose another seat.");
      const bookingRef = crDb.ref(`bookings/${bus}/${seat}`);
      try {
        await bookingRef.set(data);
      } catch (err) {
        await statusRef.remove(); // release seat if private booking write fails
        throw err;
      }
      latestTicket = {bus,seat,...data};
      rememberBooking(bus, seat, data);
      renderMyBookings();
      showTicket(latestTicket);
      selectedSeat=null; form.reset(); listenSeats();
      showBanner("Booking confirmed. Your seat is reserved.", "success");
    } catch (err) {
      showBanner(friendlyError(err), "error");
      listenSeats();
    } finally {
      btn.textContent="Confirm booking →"; updateSelection();
    }
  });

  function rememberBooking(bus, seat, data) {
    const list = JSON.parse(localStorage.getItem(myKey)||"[]");
    const id = bus+"/"+seat;
    const next = list.filter(item => item.id !== id);
    next.push({id, bus, seat, name:data.name, dept:data.dept, batch:data.batch, bookedAt:data.bookedAt});
    localStorage.setItem(myKey,JSON.stringify(next));
  }
  function renderMyBookings() {
    const box=$("myBookings"), list=JSON.parse(localStorage.getItem(myKey)||"[]");
    if (!list.length) {box.innerHTML='<div class="empty-state">Your confirmed bookings will appear here.</div>';return;}
    box.innerHTML="";
    list.slice().reverse().forEach(d=>{
      const card=document.createElement("div");card.className="my-booking-card";
      card.innerHTML=`<span>${busNames[d.bus]} · ${d.seat}</span><strong>${escapeHtml(d.name)}</strong><small>${escapeHtml(d.dept)} · Batch ${escapeHtml(d.batch)}</small><b>Saved on this device</b>`;
      box.appendChild(card);
    });
  }
  function showTicket(d) {
    $("modalMessage").textContent=`${busNames[d.bus]} · Seat ${d.seat}`;
    $("ticketPreview").innerHTML=`<div class="ticket-brand">CAMPUSRIDE <small>UNIVERSITY TRANSPORT</small></div><div class="ticket-number">CONFIRMED RESERVATION</div><h2>${escapeHtml(d.name)}</h2><div class="ticket-grid"><span>BUS<strong>${d.bus}</strong></span><span>SEAT<strong>${d.seat}</strong></span><span>DEPARTMENT<strong>${escapeHtml(d.dept)}</strong></span><span>BATCH<strong>${escapeHtml(d.batch)}</strong></span></div><p>Mobile: ${escapeHtml(d.mobile)}</p><small>Issued: ${new Date(d.bookedAt).toLocaleString()}</small>`;
    $("modal").classList.remove("hidden");
  }
  $("closeModal").onclick=()=>$("modal").classList.add("hidden");
  $("modal").addEventListener("click",e=>{if(e.target===$("modal"))$("modal").classList.add("hidden");});
  $("downloadTicket").onclick=()=>{
    if (!latestTicket || !window.html2pdf) return;
    html2pdf().from($("ticketPreview")).set({margin:10,filename:`CampusRide-Bus${latestTicket.bus}-${latestTicket.seat}.pdf`,html2canvas:{scale:2},jsPDF:{unit:"mm",format:"a5",orientation:"portrait"}}).save();
  };
  function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function friendlyError(e) {
    const m=e?.message||String(e);
    if (/PERMISSION_DENIED/i.test(m)) return "Firebase permission denied. Check Authentication providers and Database Rules in SETUP-GUIDE.";
    if (/network/i.test(m)) return "Network error. Check your internet connection and Firebase configuration.";
    return m;
  }
});


