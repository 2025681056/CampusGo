import { summarizeWeather } from './weather-summary.mjs?v=2.1';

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
  $('planActions').hidden = true;
}

$('weatherForm').addEventListener('change', resetWeather);

function confirmDestination(place) {
  selected = place;
  $('destinationName').textContent = place.name;
  $('destinationAddress').textContent = place.address || '';
  $('destination').hidden = false;
  $('changeDestination').focus();
  $('searchForm').hidden = true;
  $('voiceStatus').hidden = true;
  $('placeResults').hidden = true;
  $('candidates').replaceChildren();
  $('confirmed').textContent = '选择出行日期和时段。';
  resetWeather();
}

$('changeDestination').onclick = () => {
  selected = null;
  resetWeather();
  $('confirmed').textContent = '请先确认一个目的地。';
  $('searchForm').hidden = false;
  $('voiceStatus').textContent = '';
  $('voiceStatus').hidden = false;
  $('destination').hidden = true;
  $('keyword').focus();
  $('keyword').select();
};

$('searchForm').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('search').disabled || selected) return;
  selected = null;
  resetWeather();
  $('confirmed').textContent = '请先确认一个目的地。';
  $('candidates').replaceChildren();
  $('placeResults').hidden = false;
  $('candidates').setAttribute('aria-busy', 'true');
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
      button.type = 'button';
      const name = document.createElement('strong');
      name.textContent = place.name;
      const address = document.createElement('span');
      const type = typeof place.type === 'string' ? place.type.split('|')[0].split(';').filter(Boolean).at(-1) : '';
      address.textContent = [place.address || '地址未提供', type].filter(Boolean).join(' · ');
      button.append(name, address);
      button.onclick = () => confirmDestination(place);
      $('candidates').append(button);
    }
  } catch (error) {
    $('placeStatus').textContent = error.message;
  } finally {
    $('search').disabled = false;
    $('candidates').setAttribute('aria-busy', 'false');
  }
});

function showWeather(weather, params) {
  const hasRain = weather.rainWindows.length > 0;
  const title = hasRain ? '有降雨风险' : weather.incomplete ? '预报信息有限'
    : weather.hasHeat || weather.hasWind ? '出行前留意天气' : '天气总体平稳';
  const overview = document.createElement('section');
  overview.className = 'weather-overview';
  const heading = document.createElement('h3');
  heading.textContent = title;
  overview.append(heading);

  if (weather.temperature) {
    const [minimum, maximum] = weather.temperature;
    const temperature = document.createElement('p');
    temperature.className = 'temperature';
    temperature.textContent = (minimum === maximum ? minimum : minimum + '–' + maximum) + ' °C';
    overview.append(temperature);
  }
  const notes = document.createElement('p');
  notes.textContent = weather.incomplete ? '预报数据不完整，建议出发前复核。'
    : hasRain ? '请留意降雨提醒里的时间。'
    : weather.hasHeat || weather.hasWind ? '请留意下方出行建议。'
    : '所选时段暂无明显降雨信号，可按原计划出行。';
  overview.append(notes);
  const period = document.createElement('small');
  period.textContent = params.date + ' · ' + hourLabel(params.start_hour) + '–' + hourLabel(params.end_hour) + ' · Open-Meteo 预报';
  overview.append(period);
  $('weatherResult').append(overview);

  if (hasRain) {
    const rain = document.createElement('aside');
    rain.className = 'rain-note';
    const label = document.createElement('strong');
    label.textContent = '降雨提醒';
    const details = document.createElement('p');
    const windows = weather.rainWindows.map(({ start, end }) =>
      start === end ? hourLabel(start) : hourLabel(start) + '–' + hourLabel(end));
    details.textContent = windows.join('、') + ' 有降雨信号，建议携带雨伞。';
    rain.append(label, details);
    $('weatherResult').append(rain);
  }
  if (weather.hasHeat || weather.hasWind) {
    const caution = document.createElement('p');
    caution.className = 'weather-caution';
    caution.textContent = [
      weather.hasHeat ? '部分时段较热，建议补水并减少暴晒。' : '',
      weather.hasWind ? '部分时段风较大，骑行和经过开阔路段时请留意。' : ''
    ].filter(Boolean).join(' ');
    $('weatherResult').append(caution);
  }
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
    const records = Array.isArray(data.weather) ? data.weather : [];
    const overview = summarizeWeather(records, params, data.summary?.data_quality?.complete);
    if (!overview.hasRecords) throw new Error('所选时段暂无可用预报，请调整时间或稍后重试。');
    $('weatherStatus').textContent = '';
    showWeather(overview, params);
    draft = {
      title: String(place.name).slice(0, 100), destination_name: place.name,
      destination_lat: latitude, destination_lon: longitude,
      plan: { date: params.date, start_hour: params.start_hour, end_hour: params.end_hour, coordinate_system: params.coordinate_system }
    };
    $('save').textContent = username ? '保存出行计划' : '登录后保存';
    $('planActions').hidden = false;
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
  $('save').textContent = name ? '保存出行计划' : '登录后保存';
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
      li.textContent = (entry.destination_name || entry.title) + (plan?.date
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
  const planToSave = draft;
  $('save').disabled = true;
  try {
    await api('/api/plans', planToSave);
    if (draft === planToSave) $('saveStatus').textContent = '已保存到我的计划。';
    await loadPlans();
  } catch (error) {
    if (error.status === 401) {
      setAccount(null);
      await loadPlans();
      openAuth();
    }
    if (draft === planToSave) $('saveStatus').textContent = error.message;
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
