const products = {
  veg: { name: 'Veg Meal', price: 80 },
  nonveg: { name: 'Non-Veg Meal', price: 110 },
  kappa: { name: 'Kappa & Meen Curry', price: 80 },
  fish: { name: 'Fish Fry', price: 80 }
};
const defaultSlots = [
  { id: '12:00 PM', label: '12:00 – 1:00 PM', enabled: true },
  { id: '1:00 PM', label: '1:00 – 2:00 PM', enabled: true },
  { id: '2:00 PM', label: '2:00 – 3:00 PM', enabled: true },
  { id: '6:00 PM', label: '6:00 – 7:00 PM', enabled: true },
  { id: '7:00 PM', label: '7:00 – 8:00 PM', enabled: true },
  { id: '8:00 PM', label: '8:00 – 9:00 PM', enabled: false }
];
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
let cart = read('ll_cart', {});
let bookings = read('ll_bookings', []);
let orders = read('ll_orders', []);
let slots = read('ll_slots', defaultSlots);
let selectedSlot = '';
let currentUser = read('ll_user', null);
let activeModal = '';
let toastTimer;

const PENDING_BOOKING_KEY = 'll_pending_booking';
function getActiveUser(){
  if(currentUser && currentUser.email) return currentUser;
  const stored = read('ll_user', null);
  if(stored && stored.email){ currentUser = stored; return currentUser; }
  return null;
}
function notifyAuthChanged(user){
  window.dispatchEvent(new CustomEvent('ll:auth-changed', { detail: { user, source: 'appjs' } }));
}
function savePendingBooking(returnHash){
  try{
    const dateInput = $('#bookingDate');
    const guestInput = $('#guestCount');
    const notesInput = $('#specialRequest');
    const checkedDiet = $('input[name="diningType"]:checked');
    const payload = {
      date: dateInput ? dateInput.value : '',
      guestCount: guestInput ? guestInput.value : '2',
      slot: selectedSlot || '',
      diningType: checkedDiet ? checkedDiet.value : 'Veg',
      specialRequest: notesInput ? notesInput.value : '',
      returnTo: returnHash || '#booking',
      savedAt: Date.now()
    };
    sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(payload));
  }catch{}
}
function buildLoginRedirectUrl(returnHash){
  const target = returnHash || '#booking';
  const params = new URLSearchParams();
  params.set('next', '/' + (target.startsWith('#') ? target : '#' + target));
  if(target === '#booking'){
    const dateInput = $('#bookingDate');
    const guestInput = $('#guestCount');
    const checkedDiet = $('input[name="diningType"]:checked');
    if(dateInput && dateInput.value) params.set('bookingDate', dateInput.value);
    if(guestInput && guestInput.value) params.set('guestCount', guestInput.value);
    if(selectedSlot) params.set('slot', selectedSlot);
    if(checkedDiet && checkedDiet.value) params.set('diningType', checkedDiet.value);
  }
  return '/login?' + params.toString();
}
function restorePendingBooking(){
  try{
    let saved = null;
    const raw = sessionStorage.getItem(PENDING_BOOKING_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      if(parsed && typeof parsed === 'object'){
        if(!parsed.savedAt || Date.now() - parsed.savedAt <= 30 * 60 * 1000){
          saved = parsed;
        }else{
          sessionStorage.removeItem(PENDING_BOOKING_KEY);
        }
      }
    }
    const urlParams = new URLSearchParams(window.location.search);
    const urlDate = urlParams.get('bookingDate');
    const urlGuests = urlParams.get('guestCount');
    const urlSlot = urlParams.get('slot');
    const urlDiet = urlParams.get('diningType');
    const hasUrlBooking = Boolean(urlDate || urlGuests || urlSlot || urlDiet);
    if(!saved && !hasUrlBooking) return false;

    const merged = {
      date: (saved && saved.date) || urlDate || '',
      guestCount: (saved && saved.guestCount) || urlGuests || '',
      slot: (saved && saved.slot) || urlSlot || '',
      diningType: (saved && saved.diningType) || urlDiet || '',
      specialRequest: saved && typeof saved.specialRequest === 'string' ? saved.specialRequest : '',
      returnTo: (saved && saved.returnTo) || (hasUrlBooking ? '#booking' : '')
    };

    if(merged.date && $('#bookingDate')) $('#bookingDate').value = merged.date;
    if(merged.guestCount && $('#guestCount')) $('#guestCount').value = String(merged.guestCount);
    if(merged.slot){ selectedSlot = merged.slot; renderSlots(); }
    if(merged.diningType){
      const radio = $$(`input[name="diningType"]`).find(r => r.value === merged.diningType);
      if(radio) radio.checked = true;
    }
    if(merged.specialRequest && $('#specialRequest')) $('#specialRequest').value = merged.specialRequest;
    mealEstimate();
    sessionStorage.removeItem(PENDING_BOOKING_KEY);

    if(hasUrlBooking){
      ['bookingDate','guestCount','slot','diningType'].forEach(k=>urlParams.delete(k));
      const cleanQuery = urlParams.toString();
      history.replaceState(null,'',window.location.pathname+(cleanQuery?'?'+cleanQuery:'')+window.location.hash);
    }
    if(merged.returnTo === '#booking' && $('#booking')){
      setTimeout(()=>$('#booking').scrollIntoView({behavior:'smooth'}), 150);
    }
    return true;
  }catch{
    return false;
  }
}

function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2800)}
function openModal(html, name='generic'){ $('#modalContent').innerHTML=html;$('#modalBackdrop').classList.add('open');$('#modalBackdrop').setAttribute('aria-hidden','false');activeModal=name; }
function closeModal(){ $('#modalBackdrop').classList.remove('open');$('#modalBackdrop').setAttribute('aria-hidden','true');activeModal=''; }
function cartCount(){return Object.values(cart).reduce((a,b)=>a+b,0)}
function cartTotal(){return Object.entries(cart).reduce((a,[id,n])=>a+products[id].price*n,0)}
function updateCart(){ $('#cartCount').textContent=cartCount();save('ll_cart',cart); }
function addProduct(id){
  const user=getActiveUser();
  if(!user){
    showSignIn('Please sign in first to add items to your basket.','#menu');
    toast('Please sign in first to add items to your basket');
    return;
  }
  cart[id]=(cart[id]||0)+1;
  updateCart();
  toast(`${products[id].name} added to your basket`);
}
function renderSlots(){const grid=$('#slotGrid');if(!grid)return;grid.innerHTML='';let active=slots.filter(s=>s.enabled);if(!active.length){grid.innerHTML='<p class="empty-state">No slots available. Please check another day.</p>';return;}active.forEach(s=>{const b=document.createElement('button');b.type='button';b.className='slot-option'+(selectedSlot===s.id?' selected':'');b.textContent=s.label;b.addEventListener('click',()=>{selectedSlot=s.id;renderSlots()});grid.appendChild(b)});$('#slotHint').textContent=selectedSlot?'Selected: '+selectedSlot:'Select one slot';}
function setMinDate(){const d=new Date();const local=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);$('#bookingDate').min=local;$('#bookingDate').value=local;}
function mealEstimate(){const guests=Number($('#guestCount').value||1);const type=$('input[name="diningType"]:checked')?.value||'Veg';const unit=type==='Veg'?80:110;const total=guests*unit;$('#estimatedTotal').textContent='₹'+total;$('#advanceAmount').textContent='₹'+Math.ceil(total*.3);}
function showSignIn(promptMessage, returnHash){
  const message = promptMessage || 'Sign in to reserve your home-dining experience, keep track of orders, and manage your bookings.';
  openModal(`<div class="eyebrow">WELCOME TO LUNCH LEAF</div><h2 id="modalTitle">Come on in.</h2><p>${message}</p><button class="google-button" id="googleSignIn"><span class="google-g">G</span> Continue with Google</button><div class="demo-divider">PREVIEW ACCESS</div><div class="demo-login-grid"><button id="guestDemo">Continue as guest preview</button><button id="hostDemo">Host preview login</button></div><p style="font-size:9px;margin-top:15px">Google sign-in and account verification are not connected in this preview. Use preview access to test the screens.</p>`,'signin');
  $('#googleSignIn').onclick=()=>{ startGoogleSignIn(returnHash); };
  $('#guestDemo').onclick=()=>{currentUser={name:'Demo Guest',email:'guest.preview@lunchleaf.test',role:'guest',verified:true,provider:'demo'};save('ll_user',currentUser);closeModal();toast('Guest preview session started');};
  $('#hostDemo').onclick=()=>{currentUser={name:'Lunch Leaf Host',email:'host.preview@lunchleaf.test',role:'host',verified:true,provider:'demo'};save('ll_user',currentUser);showHostPortal();};
}
function showBookingResult(booking){openModal(`<div class="eyebrow">RESERVATION CREATED</div><h2 id="modalTitle">Your table is almost ready.</h2><p>Your preview booking has been saved on this device. Pay the advance in the real website to confirm the reservation.</p><div class="booking-summary"><div><span>Booking reference</span><strong>${booking.ref}</strong></div><small>${booking.date} · ${booking.slot} · ${booking.guests} guest(s)</small><small>Estimated total <b>₹${booking.total}</b> · Advance <b>₹${booking.advance}</b></small></div><button class="button button-primary button-full" id="demoPay">Simulate advance payment</button><p class="form-footnote">Demo only — no payment gateway is connected and no money will be charged.</p>`,'payment');
  $('#demoPay').onclick=()=>{bookings=bookings.map(b=>b.ref===booking.ref?{...b,paymentStatus:'Advance paid (demo)',status:'Confirmed (demo)'}:b);save('ll_bookings',bookings);closeModal();toast('Demo advance marked as paid. No real transaction occurred.');};
}
function submitBooking(e){
  e.preventDefault();
  const user=getActiveUser();
  if(!user||user.role!=='guest'){
    savePendingBooking('#booking');
    window.location.assign(buildLoginRedirectUrl('#booking'));
    return;
  }
  if(!selectedSlot){toast('Please select an available time slot');return;}
  const date=$('#bookingDate').value;
  if(!date){toast('Please choose a date');return;}
  const guests=Number($('#guestCount').value);
  const kind=$('input[name="diningType"]:checked').value;
  const total=guests*(kind==='Veg'?80:110);
  const booking={ref:'LL-'+Math.random().toString(36).slice(2,7).toUpperCase(),guest:user.name,email:user.email,date,slot:selectedSlot,guests,kind,notes:$('#specialRequest').value,total,advance:Math.ceil(total*.3),paymentStatus:'Advance pending',status:'Awaiting advance',createdAt:new Date().toISOString()};
  bookings.push(booking);
  save('ll_bookings',bookings);
  try{sessionStorage.removeItem(PENDING_BOOKING_KEY);}catch{}
  showBookingResult(booking);
}
function showGuestPortal(){const user=getActiveUser();if(!user||user.role!=='guest'){showSignIn();return;}const mine=bookings.filter(b=>b.email===user.email);orders=read('ll_orders',[]);const myOrders=orders.filter(o=>o.email===user.email);openModal(`<div class="dashboard-header"><div><div class="eyebrow">GUEST PORTAL</div><h2 id="modalTitle">Hello, ${user.name.split(' ')[0]}.</h2></div><button class="button button-outline" id="signOut">Sign out</button></div><p>Your bookings and order activity, all in one place.</p><div class="dashboard-stats"><div class="stat-box"><small>My bookings</small><b>${mine.length}</b></div><div class="stat-box"><small>Confirmed</small><b>${mine.filter(b=>b.status.includes('Confirmed')).length}</b></div><div class="stat-box"><small>Guest status</small><b>Active</b></div></div><h3 class="host-section-title">Your reservations</h3>${mine.length?mine.map(b=>`<div class="booking-row"><div><strong>${b.date} · ${b.slot}</strong><small>${b.guests} guest(s) · ${b.kind}<br/>Ref: ${b.ref}<br/>Advance: ₹${b.advance} · ${b.paymentStatus}</small></div><span class="status-chip ${b.status.includes('Confirmed')?'confirmed':''}">${b.status}</span></div>`).join(''):'<div class="empty-state">No reservations yet. Book your first home-dining experience.</div>'}<h3 class="host-section-title">Your order requests</h3>${myOrders.length?myOrders.map(o=>`<div class="booking-row"><div><strong>${o.id}</strong><small>${Object.entries(o.items).map(([id,n])=>`${products[id].name} × ${n}`).join(', ')}<br/>Placed ${new Date(o.date).toLocaleString()}</small></div><span class="status-chip">₹${o.total}</span></div>`).join(''):'<div class="empty-state">No order requests yet.</div>'}<div class="modal-actions"><button class="button button-primary" id="goBook">Book a table</button></div>`,'guest');
  $('#signOut').onclick=signOut;$('#goBook').onclick=()=>{closeModal();$('#booking').scrollIntoView({behavior:'smooth'});};
}
function showHostPortal(){if(!currentUser||currentUser.role!=='host'){showSignIn();return;}const confirmed=bookings.filter(b=>b.status.includes('Confirmed')).length;const paid=bookings.filter(b=>b.paymentStatus.includes('paid')).length;orders=read('ll_orders',[]);openModal(`<div class="dashboard-header"><div><div class="eyebrow">HOST PORTAL · MAIN HOST</div><h2 id="modalTitle">Your kitchen, ${currentUser.name.split(' ')[0]}.</h2></div><button class="button button-outline" id="hostSignOut">Sign out</button></div><p>Manage the first Lunch Leaf home host. Additional family hosts can be enabled when the platform expands.</p><div class="dashboard-stats"><div class="stat-box"><small>Total bookings</small><b>${bookings.length}</b></div><div class="stat-box"><small>Confirmed</small><b>${confirmed}</b></div><div class="stat-box"><small>Advances paid</small><b>${paid}</b></div></div><h3 class="host-section-title">Bookings</h3>${bookings.length?bookings.slice().reverse().map(b=>`<div class="booking-row"><div><strong>${b.guest} · ${b.date}</strong><small>${b.slot} · ${b.guests} guest(s) · ${b.kind}<br/>${b.email} · Ref ${b.ref}<br/>Advance ₹${b.advance} · ${b.paymentStatus}</small></div><span class="status-chip ${b.status.includes('Confirmed')?'confirmed':''}">${b.status}</span></div>`).join(''):'<div class="empty-state">New guest bookings will appear here.</div>'}<h3 class="host-section-title">Order requests</h3>${orders.length?orders.slice().reverse().map(o=>`<div class="booking-row"><div><strong>${o.id}</strong><small>${o.email}<br/>${Object.entries(o.items).map(([id,n])=>`${products[id].name} × ${n}`).join(', ')}</small></div><span class="status-chip">₹${o.total}</span></div>`).join(''):'<div class="empty-state">New order requests will appear here.</div>'}<h3 class="host-section-title">Availability management</h3><p style="font-size:9px">Turn time slots on or off. Changes apply to this local preview.</p><div id="hostSlotList">${slots.map((s,i)=>`<div class="slot-admin-row"><span>${s.label}</span><label><input type="checkbox" data-slot-index="${i}" ${s.enabled?'checked':''}/> Available</label></div>`).join('')}</div><h3 class="host-section-title">Add a time slot</h3><form class="inline-form" id="addSlotForm"><input id="newSlotName" placeholder="e.g. 9:00 – 10:00 PM" required/><button type="submit">Add slot +</button></form><div class="host-section-title">Host management</div><p style="font-size:9px">Current setup: 1 main host. Multi-host onboarding should be enabled in the production admin panel with separate permissions and host-specific calendars.</p>`,'host');
  $('#hostSignOut').onclick=signOut;
  $$('[data-slot-index]').forEach(cb=>cb.addEventListener('change',()=>{slots[Number(cb.dataset.slotIndex)].enabled=cb.checked;save('ll_slots',slots);renderSlots();toast('Slot availability updated');}));
  $('#addSlotForm').onsubmit=(e)=>{e.preventDefault();const label=$('#newSlotName').value.trim();if(!label)return;slots.push({id:label,label,enabled:true});save('ll_slots',slots);showHostPortal();toast('New slot added');};
}
async function getCsrfToken(){const res=await fetch('/api/auth/csrf',{credentials:'same-origin'});if(!res.ok)throw new Error('csrf '+res.status);return (await res.json()).csrfToken;}
function postToAuth(path,fields){const form=document.createElement('form');form.method='POST';form.action=path;Object.entries(fields).forEach(([k,v])=>{const i=document.createElement('input');i.type='hidden';i.name=k;i.value=v;form.appendChild(i);});document.body.appendChild(form);form.submit();}
async function startGoogleSignIn(returnHash){
  const targetHash = returnHash || (selectedSlot ? '#booking' : window.location.hash || '');
  savePendingBooking(targetHash);
  // Google refuses to render its consent screen inside iframes, and auth cookies are blocked in third-party frames.
  if(window.self!==window.top){window.open('/?signin=google','_blank','noopener');toast('Continue signing in with Google in the new tab');return;}
  try{
    const csrfToken=await getCsrfToken();
    const callbackUrl = window.location.origin + window.location.pathname + window.location.search + targetHash;
    postToAuth('/api/auth/signin/google',{csrfToken,callbackUrl});
  }catch{
    toast('Google sign-in is unavailable right now. Please try again.');
  }
}
async function syncAuthSession(){
  try{
    const res=await fetch('/api/auth/session',{credentials:'same-origin'});
    if(!res.ok)return;
    const session=await res.json();
    if(session&&session.user&&session.user.email){
      currentUser={
        id:session.user.email,
        name:session.user.name||session.user.email,
        email:session.user.email,
        image:session.user.image||'',
        role:'guest',
        verified:true,
        provider:'google'
      };
      save('ll_user',currentUser);
      notifyAuthChanged(currentUser);
    }else if(currentUser&&currentUser.provider==='google'){
      currentUser=null;
      localStorage.removeItem('ll_user');
      notifyAuthChanged(null);
    }
  }catch{}
}
async function signOut(){
  const wasGoogle=currentUser&&currentUser.provider==='google';
  currentUser=null;
  localStorage.removeItem('ll_user');
  try{sessionStorage.removeItem(PENDING_BOOKING_KEY);}catch{}
  closeModal();
  if(wasGoogle){
    try{
      const csrfToken=await getCsrfToken();
      await fetch('/api/auth/signout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrfToken,callbackUrl:location.origin+'/'})});
    }catch{}
  }
  notifyAuthChanged(null);
  toast('You have signed out');
}
window.addEventListener('ll:auth-changed',(e)=>{
  const detail=e&&e.detail;
  if(!detail||detail.source==='appjs')return;
  currentUser=detail.user||null;
});
window.addEventListener('storage',(e)=>{
  if(e.key==='ll_user'){
    currentUser=read('ll_user',null);
  }
});
if(window.self===window.top&&new URLSearchParams(location.search).get('signin')==='google'){history.replaceState(null,'',location.pathname+location.hash);startGoogleSignIn();}
else syncAuthSession();
function showCart(){const items=Object.entries(cart).filter(([id,n])=>n>0);const html=items.length?items.map(([id,n])=>`<div class="cart-line"><div><b>${products[id].name}</b><small style="display:block;color:#899187;margin-top:4px">₹${products[id].price} × ${n}</small></div><div><b>₹${products[id].price*n}</b><br/><button data-remove="${id}">Remove one</button></div></div>`).join(''):'<div class="empty-state">Your basket is waiting for something delicious.</div>';openModal(`<div class="eyebrow">YOUR LUNCH LEAF BASKET</div><h2 id="modalTitle">A little something.</h2>${html}<div class="booking-summary"><div><span>Basket total</span><strong>₹${cartTotal()}</strong></div></div><button class="button button-primary button-full" id="orderRequest">Send order request</button><p class="form-footnote">Order requests are saved only in this browser preview. Live ordering requires a backend and host confirmation.</p>`,'cart');$$('[data-remove]').forEach(b=>b.onclick=()=>{const id=b.dataset.remove;cart[id]--;if(cart[id]<=0)delete cart[id];updateCart();showCart();});$('#orderRequest').onclick=()=>{if(!cartCount()){toast('Add an item to your basket first');return;}const user=getActiveUser();if(!user||user.role!=='guest'){showSignIn('Please sign in as a guest to send your order request.','#menu');return;}const order={id:'ORD-'+Math.random().toString(36).slice(2,7).toUpperCase(),items:cart,total:cartTotal(),email:user.email,date:new Date().toISOString()};orders=read('ll_orders',[]);orders.push(order);save('ll_orders',orders);cart={};updateCart();closeModal();toast('Demo order request saved. The host will need to confirm it in production.');};}

$('#modalClose').onclick=closeModal;$('#modalBackdrop').addEventListener('click',e=>{if(e.target.id==='modalBackdrop')closeModal()});$('#loginButton').onclick=()=>{const user=getActiveUser();return user?(user.role==='host'?showHostPortal():showGuestPortal()):showSignIn();};$('#guestPortalButton').onclick=showGuestPortal;$('#hostPortalButton').onclick=()=>{const user=getActiveUser();if(!user||user.role!=='host')showSignIn();else showHostPortal()};$('#cartButton').onclick=showCart;$('#bookNowButton').onclick=()=>$('#booking').scrollIntoView({behavior:'smooth'});$('#bookingForm').addEventListener('submit',submitBooking);$('#guestCount').addEventListener('change',mealEstimate);$$('input[name="diningType"]').forEach(x=>x.addEventListener('change',mealEstimate));$$('[data-add]').forEach(b=>b.addEventListener('click',()=>addProduct(b.dataset.add)));$('#mobileMenu').onclick=()=>$('#mainNav').classList.toggle('open');$$('#mainNav a').forEach(a=>a.addEventListener('click',()=>$('#mainNav').classList.remove('open')));
setMinDate();renderSlots();const restoredBooking=restorePendingBooking();mealEstimate();updateCart();$('#year').textContent=new Date().getFullYear();
if(restoredBooking){toast('Your booking selections have been restored.');}
