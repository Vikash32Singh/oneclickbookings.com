/*
Simple Agent Console client for the marketing site.
- Enter API Base (e.g. http://localhost:8080/api)
- Enter Agent ID and press Load Bookings
- Use actions: Accept, Decline, Mark Offline Paid, Pay (Razorpay)
*/

function $(id){return document.getElementById(id)}

function showAlert(msg, type='info'){
  const a = document.createElement('div');
  a.className = `alert alert-${type} mt-2`;
  a.innerText = msg;
  $('alerts').appendChild(a);
  setTimeout(()=> a.remove(), 6000);
}

function apiUrl(apiBase, path){
  // ensure no double slashes
  return apiBase.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
}

async function fetchBookings(){
  const apiBase = $('apiBase').value.trim();
  const agentId = $('agentId').value.trim();
  if(!apiBase || !agentId){ showAlert('API base and Agent ID required', 'warning'); return; }
  const token = $('agentToken').value.trim();
  const url = apiUrl(apiBase, `bookings/agent/${agentId}`);
  try{
    const headers = token ? { 'X-Agent-Token': token } : {};
    const res = await fetch(url, { headers });
    if(!res.ok) throw new Error(await res.text());
    const list = await res.json();
    renderBookings(list);
    showAlert('Loaded bookings', 'success');
  }catch(e){ showAlert('Failed to load bookings: '+e.message,'danger'); }
}

function renderBookings(list){
  const tbody = document.querySelector('#bookingsTable tbody');
  tbody.innerHTML = '';
  if(!Array.isArray(list) || list.length===0){
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No bookings</td></tr>';
    return;
  }
  list.forEach(b => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${b.id}</td>
      <td>${b.customer?.name || (b.customer?.id? 'User '+b.customer.id:'-')}</td>
      <td>${b.startTime || '-'}</td>
      <td>${b.serviceType || '-'}</td>
      <td>${b.price != null ? b.price.toFixed(2) : '-'}</td>
      <td>${b.status}</td>
      <td></td>
    `;
    const actionsTd = tr.querySelector('td:last-child');

    const acceptBtn = document.createElement('button');
    acceptBtn.className = 'btn btn-sm btn-success me-1 mb-1';
    acceptBtn.innerText = 'Accept';
    acceptBtn.onclick = () => acceptBooking(b.id);

    const declineBtn = document.createElement('button');
    declineBtn.className = 'btn btn-sm btn-danger me-1 mb-1';
    declineBtn.innerText = 'Decline';
    declineBtn.onclick = () => declineBooking(b.id);

    const offlineBtn = document.createElement('button');
    offlineBtn.className = 'btn btn-sm btn-secondary me-1 mb-1';
    offlineBtn.innerText = 'Mark Paid (Offline)';
    offlineBtn.onclick = () => markOffline(b.id);

    const payBtn = document.createElement('button');
    payBtn.className = 'btn btn-sm btn-warning mb-1';
    payBtn.innerText = 'Pay (Razorpay)';
    payBtn.onclick = () => startRazorpayFlow(b.id, b.price);

    actionsTd.appendChild(acceptBtn);
    actionsTd.appendChild(declineBtn);
    actionsTd.appendChild(offlineBtn);
    actionsTd.appendChild(payBtn);

    tbody.appendChild(tr);
  });
}

async function acceptBooking(id){
  const apiBase = $('apiBase').value.trim();
  try{
    const token = $('agentToken').value.trim();
    const headers = token ? { 'X-Agent-Token': token } : {};
    const res = await fetch(apiUrl(apiBase, `bookings/${id}/accept`), { method: 'POST', headers });
    if(!res.ok) throw new Error(await res.text());
    showAlert('Booking accepted', 'success');
    fetchBookings();
  }catch(e){ showAlert('Accept failed: '+e.message,'danger'); }
}
async function declineBooking(id){
  const apiBase = $('apiBase').value.trim();
  try{
    const token = $('agentToken').value.trim();
    const headers = token ? { 'X-Agent-Token': token } : {};
    const res = await fetch(apiUrl(apiBase, `bookings/${id}/decline`), { method: 'POST', headers });
    if(!res.ok) throw new Error(await res.text());
    showAlert('Booking declined', 'success');
    fetchBookings();
  }catch(e){ showAlert('Decline failed: '+e.message,'danger'); }
}
// Generate token using admin key
async function generateToken(){
  const apiBase = $('apiBase').value.trim();
  const agentId = $('agentId').value.trim();
  const adminKey = $('adminKey').value.trim();
  if(!apiBase || !agentId){ showAlert('API base and Agent ID required', 'warning'); return; }
  try{
    const headers = adminKey ? { 'X-Admin-Key': adminKey } : {};
    const res = await fetch(apiUrl(apiBase, `agents/${agentId}/token`), { method: 'POST', headers });
    if(!res.ok) throw new Error(await res.text());
    const token = await res.text();
    $('agentToken').value = token;
    showAlert('Token generated and set into Agent Token field (copy to agent safely).', 'success');
  }catch(e){ showAlert('Generate token failed: '+e.message,'danger'); }
}async function markOffline(id){
  const apiBase = $('apiBase').value.trim();
  try{
    const token = $('agentToken').value.trim();
    const headers = token ? { 'X-Agent-Token': token } : {};
    const res = await fetch(apiUrl(apiBase, `payments/${id}/offline`), { method: 'POST', headers });
    if(!res.ok) throw new Error(await res.text());
    showAlert('Marked as paid (offline)', 'success');
    fetchBookings();
  }catch(e){ showAlert('Offline mark failed: '+e.message,'danger'); }
}

async function startRazorpayFlow(bookingId, amount){
  const apiBase = $('apiBase').value.trim();
  const key = $('razorKey').value.trim();
  if(!key){ showAlert('Enter Razorpay key (test key) to use checkout', 'warning'); return; }
  try{
    const res = await fetch(apiUrl(apiBase, `payments/${bookingId}/razorpay/create-order`), { method: 'POST' });
    if(!res.ok) throw new Error(await res.text());
    const order = await res.json();
    // Prepare Razorpay options
    const options = {
      key: key,
      amount: order.amount || Math.round((amount||0)*100),
      currency: order.currency || 'INR',
      name: 'OneClickBookings',
      description: `Booking #${bookingId}`,
      order_id: order.id,
      handler: async function(response){
        // On success, confirm checkout at backend
        const payload = {
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature
        };
        const confirmRes = await fetch(apiUrl(apiBase, `payments/${bookingId}/razorpay/confirm-checkout`), { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload) });
        if(!confirmRes.ok) { showAlert('Confirm failed: '+await confirmRes.text(), 'danger'); return; }
        showAlert('Payment confirmed and booking accepted', 'success');
        fetchBookings();
      },
      prefill: { name: '', email: '' },
      theme: { color: '#0d6efd' }
    };
    const rzp = new Razorpay(options);
    rzp.open();
  }catch(e){ showAlert('Create order failed: '+e.message,'danger'); }
}

// UI wiring
$('loadBtn').addEventListener('click', fetchBookings);
$('refreshBtn').addEventListener('click', fetchBookings);
$('genTokenBtn').addEventListener('click', generateToken);

// If the page is opened with ?agent=ID and ?api=URL, prefill
(function parseQuery(){
  const qp = new URLSearchParams(location.search);
  if(qp.get('agent')) $('agentId').value = qp.get('agent');
  if(qp.get('api')) $('apiBase').value = qp.get('api');
})();
