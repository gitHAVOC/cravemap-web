const byId = id => document.getElementById(id);
const form = byId('search');
const box = byId('locationBox');
const query = byId('query');
const radius = byId('radius');
const results = byId('results');
const statusLine = byId('status');
const list = byId('list');
let place;
let version = 0;
let pending = false;
radius.hidden = true;

function chooseLocation(location, label) {
  place = location;
  byId('where').textContent = label + ' ⌄';
  radius.hidden = !place.lat;
  box.close();
  if (pending && query.value.trim()) form.requestSubmit();
}

byId('where').onclick = () => {
  pending = !results.hidden;
  box.showModal();
};
byId('closeBox').onclick = () => box.close();
byId('manual').onsubmit = event => {
  event.preventDefault();
  const city = byId('city').value.trim();
  const locality = byId('area').value.trim();
  if (city) chooseLocation({city, ...(locality && {locality})}, [locality,city].filter(Boolean).join(', '));
};
byId('locate').onclick = () => {
  const message = byId('message');
  message.textContent = 'Finding your location…';
  const failed = () => message.textContent = 'Location unavailable. Enter your city below.';
  if (!navigator.geolocation) return failed();
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (!box.open) return;
    if (coords.accuracy > 3000) return failed();
    message.textContent = '';
    chooseLocation({lat:coords.latitude.toFixed(3),lon:coords.longitude.toFixed(3)}, 'Near me');
  }, failed, {timeout:10000});
};

function parse(text) {
  const cap = text.match(/(?:under|below|less than|₹)\s*₹?\s*([\d,]+)/i);
  const diet = text.match(/\b(non[- ]?veg(?:etarian)?|veg(?:etarian)?)\b/i);
  const dish = text.replace(cap?.[0] || '', '').replace(diet?.[0] || '', '')
    .replace(/\b(near me|best|ke andar|please)\b/gi,' ').trim().replace(/\s+/g,' ');
  return {
    dish,
    budget: cap ? Number(cap[1].replaceAll(',','')) : Number(byId('budget').value) || Infinity,
    veg: diet ? String(!/^non/i.test(diet[0])) : byId('diet').value
  };
}

function relevant(rows, filters) {
  const normalize = value => value.toLowerCase().replace(/momos/g,'momo').replace(/biriyani/g,'biryani').replace(/chilli/g,'chili');
  const terms = normalize(filters.dish).split(/\s+/);
  const branches = new Map();
  for (const row of rows) {
    if (!row.rid || !row.name || !row.r_name || row.currency !== 'INR') continue;
    if (!(row.price > 0 && row.price < filters.budget)) continue;
    if (filters.veg && String(row.veg) !== filters.veg) continue;
    if (place.lat && !(Number.isFinite(row.dist_m) && row.dist_m <= Number(radius.value))) continue;
    const name = normalize(row.name);
    if (!terms.every(term => name.includes(term))) continue;
    const current = branches.get(row.rid);
    if (!current || row.price < current.price) branches.set(row.rid,row);
  }
  return [...branches.values()].sort((a,b) => (a.dist_m - b.dist_m) || a.price - b.price).slice(0,10);
}

function element(tag,text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showDish(row) {
  const card = document.createElement('article');
  const copy = document.createElement('div');
  const address = [row.r_name,row.locality,row.city].filter(Boolean).join(', ');
  const details = [address];
  if (place.lat) details.push((row.dist_m/1000).toFixed(1)+' km');
  if (typeof row.veg === 'boolean') details.push(row.veg ? 'Veg' : 'Non-veg');
  copy.append(element('h3',row.name),element('p',details.join(' · ')));
  if (row.restaurant_url?.startsWith('https://indiarestros.com/')) {
    const source = element('a','Menu & details ↗');
    source.href = row.restaurant_url;
    source.target = '_blank';
    copy.append(source);
  }
  const directions = element('a','Directions ↗');
  directions.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address);
  directions.target = '_blank';
  copy.append(directions);
  card.append(copy,element('strong','₹'+row.price));
  list.append(card);
}

form.onsubmit = async event => {
  event.preventDefault();
  const id = ++version;
  if (!place) {
    pending = true;
    box.showModal();
    return;
  }
  const filters = parse(query.value);
  results.hidden = false;
  list.replaceChildren();
  byId('heading').textContent = filters.dish || 'Choose a dish';
  results.focus();
  results.scrollIntoView({block:'start'});
  if (!filters.dish) {
    statusLine.textContent = 'Add a dish name, like masala dosa.';
    return;
  }
  statusLine.textContent = 'Checking menus…';
  const params = new URLSearchParams({...place,q:filters.dish,limit:50});
  if (place.lat) params.set('radius_m',radius.value);
  if (filters.veg) params.set('veg',filters.veg);
  if (Number.isFinite(filters.budget)) params.set('max_price',filters.budget);
  try {
    const response = await fetch('https://indiarestros.com/api/v1/dishes?'+params,{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Menu unavailable');
    const data = await response.json();
    if (id !== version) return;
    const matches = relevant(data.results,filters);
    statusLine.textContent = matches.length ? 'IndiaRestros menu prices · Confirm prices and availability with the restaurant.'
      : 'No matching listings found. Coverage may be limited. Try another dish, area or budget.';
    matches.forEach(showDish);
  } catch {
    if (id === version) statusLine.textContent = 'Menus are unavailable right now. Please search again shortly.';
  }
};
form.onreset = () => {
  version++;
  results.hidden = true;
};
form.onchange = event => {
  if (event.target.tagName === 'SELECT' && !results.hidden && query.value.trim()) form.requestSubmit();
};
document.querySelectorAll('[data-dish]').forEach(button => {
  button.onclick = () => {
    query.value = button.dataset.dish;
    form.requestSubmit();
  };
});
