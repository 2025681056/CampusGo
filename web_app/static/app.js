const $ = id => document.getElementById(id);
let selected = null;
let draft = null;
let username = null;
let authMode = 'login';
let weatherVersion = 0;
let plansVersion = 0;

async function api(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  const field = Array.isArray(data.detail) ? data.detail[0]?.loc?.at(-1) : '';
  const messages = { username: '用户名需为 3～40 个字符。', password: '密码需为 8～128 个字符。' };
  const message = messages[field] || (typeof data.detail === 'string' && data.detail)
    || (response.status === 422 ? '请检查输入内容和时间格式。' : '请求失败，请稍后重试。');
  throw Object.assign(new Error(message), { status: response.status, field });
}

function shenzhenDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts();
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type).value).join('-');
}

function hourLabel(hour) {
  return String(hour).padStart(2, '0') + ':00';
}

$('date').value = shenzhenDate();
for (const [id, hour] of [['start', 8], ['end', 20]]) {
  for (let i = 0; i < 24; i++) $(id).add(new Option(hourLabel(i), i));
  $(id).value = hour;
}

function resetWeather() {
  weatherVersion++;
  draft = null;
  $('weatherStatus').textContent = '';
  $('saveStatus').textContent = '';
  $('weatherResult').replaceChildren();
  $('weather').disabled = !selected;
  $('advice').hidden = true;
  $('save').hidden = true;
}

$('weatherForm').addEventListener('change', resetWeather);
$('searchForm').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('search').disabled) return;
  selected = null;
  resetWeather();
  $('confirmed').textContent = '请先确认一个目的地。';
  $('candidates').replaceChildren();
  $('placeStatus').textContent = '正在搜索候选地点…';
  $('search').disabled = true;
  try {
    const data = await api('/api/location/search', {
      keyword: $('keyword').value.trim(), city: $('city').value.trim()
    });
    if (!data.success) throw new Error(data.error || '地点服务暂时不可用。');
    const candidates = [...(data.exact_match || []), ...(data.fuzzy_match || [])];
    $('placeStatus').textContent = candidates.length ? '请点击要前往的地点。' : '没有找到候选，请试试完整名称。';
    for (const place of candidates) {
      const button = document.createElement('button');
      button.className = 'candidate';
      button.setAttribute('aria-pressed', 'false');
      button.textContent = place.name;
      const address = document.createElement('span');
      address.textContent = place.address || '地址未提供';
      button.append(address);
      button.onclick = () => {
        selected = place;
        for (const item of $('candidates').children) item.setAttribute('aria-pressed', String(item === button));
        $('confirmed').textContent = '已确认：' + place.name;
        resetWeather();
      };
      $('candidates').append(button);
    }
  } catch (error) {
    $('placeStatus').textContent = error.message;
  } finally {
    $('search').disabled = false;
  }
});

function showWeather(records) {
  const wrap = document.createElement('div');
  wrap.className = 'tableWrap';
  const table = document.createElement('table');
  const heading = table.createTHead().insertRow();
  for (const title of ['时间', '温度 °C', '降水概率 %', '湿度 %', '风速 km/h']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    heading.append(cell);
  }
  const body = table.createTBody();
  for (const row of records) {
    const line = body.insertRow();
    for (const value of [row.time?.split('T').at(-1), row.temperature, row.precipitation_probability, row.humidity, row.wind_speed]) {
      line.insertCell().textContent = value ?? '—';
    }
  }
  wrap.append(table);
  $('weatherResult').append(wrap);
}

$('weatherForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!selected || $('weather').disabled) return;
  resetWeather();
  const version = weatherVersion;
  const place = selected;
  const { latitude, longitude, coordinate_system } = place;
  const params = {
    latitude, longitude, coordinate_system: coordinate_system || 'GCJ-02',
    date: $('date').value, start_hour: Number($('start').value), end_hour: Number($('end').value)
  };
  if (params.end_hour < params.start_hour) {
    $('weatherStatus').textContent = '结束时间不能早于开始时间。';
    return;
  }
  $('weather').disabled = true;
  $('weatherStatus').textContent = '正在查询预报…';
  try {
    const data = await api('/api/weather', params);
    if (version !== weatherVersion) return;
    if (!data.success) throw new Error(data.error || '天气查询失败。');
    showWeather(data.weather || []);
    const complete = data.summary?.data_quality?.complete === true;
    $('weatherStatus').textContent = complete ? 'Open-Meteo 逐小时预报' : '预报数据可能不完整。';
    const rain = data.summary?.precipitation_probability?.max;
    if (typeof rain === 'number') {
      $('advice').textContent = '已返回时段最高降水概率为 ' + rain + '%。' + (rain >= 50 ? '建议带伞。' : '');
      $('advice').hidden = false;
    }
    draft = {
      title: String(place.name).slice(0, 100), destination_name: place.name,
      destination_lat: latitude, destination_lon: longitude,
      plan: { date: params.date, start_hour: params.start_hour, end_hour: params.end_hour, coordinate_system: params.coordinate_system }
    };
    $('save').hidden = false;
  } catch (error) {
    if (version === weatherVersion) $('weatherStatus').textContent = error.message;
  } finally {
    if (version === weatherVersion) $('weather').disabled = false;
  }
});

function setAccount(name) {
  username = name;
  $('accountName').textContent = name || '游客';
  $('login').hidden = Boolean(name);
  $('logout').hidden = !name;
}

async function loadPlans() {
  const version = ++plansVersion;
  $('plans').replaceChildren();
  $('plansStatus').textContent = username ? '正在读取计划…' : '登录后可以查看和保存出行计划。';
  if (!username) return;
  try {
    const data = await api('/api/plans');
    if (version !== plansVersion) return;
    $('plansStatus').textContent = data.plans.length ? '' : '还没有保存的计划。';
    for (const entry of data.plans) {
      const li = document.createElement('li');
      const plan = entry.plan;
      li.textContent = entry.title + (plan?.date
        ? ' · ' + plan.date + ' ' + hourLabel(plan.start_hour) + '–' + hourLabel(plan.end_hour) : '');
      $('plans').append(li);
    }
  } catch (error) {
    if (version !== plansVersion) return;
    if (error.status === 401) setAccount(null);
    $('plansStatus').textContent = error.message;
  }
}

function configureAuth(mode, message = '') {
  authMode = mode;
  const registering = mode === 'register';
  $('authTitle').textContent = registering ? '创建 CampusGo 账号' : '登录 CampusGo';
  $('authSubmit').textContent = registering ? '注册' : '登录';
  $('authSwitch').textContent = registering ? '已有账号，去登录' : '创建账号';
  $('password').autocomplete = registering ? 'new-password' : 'current-password';
  $('authMsg').textContent = message;
}

function openAuth() {
  configureAuth('login');
  $('auth').showModal();
}

$('login').onclick = openAuth;
$('closeAuth').onclick = () => $('auth').close();
$('auth').addEventListener('close', () => { $('password').value = ''; });
$('authSwitch').onclick = () => configureAuth(authMode === 'login' ? 'register' : 'login');
$('authForm').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('authSubmit').disabled) return;
  const mode = authMode;
  const name = $('username').value.trim();
  if ([...name].length < 3) {
    $('authMsg').textContent = '用户名去除首尾空格后至少需要 3 个字符。';
    $('username').focus();
    return;
  }
  $('authSubmit').disabled = $('authSwitch').disabled = true;
  $('authMsg').textContent = '正在提交…';
  try {
    const data = await api('/api/auth/' + mode, { username: name, password: $('password').value });
    $('password').value = '';
    if (mode === 'register') {
      configureAuth('login', '注册成功，请输入密码登录。');
      $('password').focus();
    } else {
      setAccount(data.username);
      $('auth').close();
      await loadPlans();
    }
  } catch (error) {
    $('authMsg').textContent = error.message;
    if (['username', 'password'].includes(error.field)) $(error.field).focus();
  } finally {
    $('authSubmit').disabled = $('authSwitch').disabled = false;
  }
});

$('logout').onclick = async () => {
  $('logout').disabled = true;
  try {
    await api('/api/auth/logout', {});
    setAccount(null);
    await loadPlans();
  } catch (error) {
    $('plansStatus').textContent = error.message;
  } finally {
    $('logout').disabled = false;
  }
};

$('save').onclick = async () => {
  if (!draft) return;
  if (!username) { openAuth(); return; }
  $('save').disabled = true;
  try {
    await api('/api/plans', draft);
    $('saveStatus').textContent = '已保存到我的计划。';
    await loadPlans();
  } catch (error) {
    if (error.status === 401) {
      setAccount(null);
      await loadPlans();
      openAuth();
    }
    $('saveStatus').textContent = error.message;
  } finally {
    $('save').disabled = false;
  }
};

$('voice').onclick = () => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    $('voiceStatus').textContent = '当前浏览器不支持语音输入，请输入地点名称。';
    return;
  }
  const recognition = new Recognition();
  recognition.lang = 'zh-CN';
  recognition.onresult = event => {
    $('keyword').value = event.results[0][0].transcript;
    $('voiceStatus').textContent = '已填入识别结果，可编辑后搜索。';
  };
  recognition.onerror = () => { $('voiceStatus').textContent = '语音识别失败，请改用文字输入。'; };
  recognition.onend = () => {
    $('voice').disabled = false;
    if ($('voiceStatus').textContent === '正在识别…') $('voiceStatus').textContent = '没有识别到文字。';
  };
  try {
    recognition.start();
    $('voice').disabled = true;
    $('voiceStatus').textContent = '正在识别…';
  } catch {
    $('voiceStatus').textContent = '无法开始语音识别。';
  }
};

api('/api/auth/me').then(data => {
  if (!username) setAccount(data.username);
  return loadPlans();
}).catch(error => {
  if (error.status !== 401) $('plansStatus').textContent = error.message;
});
