import { campusApi } from './api-client.mjs?v=2.4';

const byId = id => document.getElementById(id);
const form = byId('nearbyForm');
const button = byId('nearbySearch');
const status = byId('nearbyStatus');
const results = byId('nearbyResults');
let center = null;
let revision = 0;

export function setNearbyCenter(place) {
  center = place;
  revision++;
  button.disabled = false;
  results.replaceChildren();
  status.textContent = '';
  byId('nearbyPanel').hidden = !place;
  byId('nearbyCenter').textContent = place ? '以「' + place.name + '」为中心' : '';
}

for (const shortcut of form.parentElement.querySelectorAll('[data-nearby-keyword]')) {
  shortcut.addEventListener('click', () => {
    byId('nearbyKeyword').value = shortcut.dataset.nearbyKeyword;
    byId('nearbyCategory').value = '';
    byId('nearbyKeyword').focus();
  });
}

function appendPlace(place) {
  const item = document.createElement('li');
  item.className = 'plan-row';
  const detail = document.createElement('div');
  detail.className = 'plan-detail';
  const title = document.createElement('strong');
  title.textContent = place.name;
  const metadata = document.createElement('div');
  metadata.className = 'plan-time';
  metadata.textContent = [place.address, place.type].filter(Boolean).join(' · ');
  const distance = document.createElement('span');
  distance.className = 'nearby-distance';
  distance.textContent = Number.isFinite(place.distance_m) ? place.distance_m + ' 米' : '距离未提供';
  detail.append(title, metadata);
  item.append(detail, distance);
  results.append(item);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!center || button.disabled) return;
  const keyword = byId('nearbyKeyword').value.trim();
  const category = byId('nearbyCategory').value || null;
  results.replaceChildren();
  if (!keyword && !category) {
    status.textContent = '请输入关键词或选择分类。';
    return;
  }
  const requestRevision = ++revision;
  button.disabled = true;
  status.textContent = '正在搜索目的地周边…';
  try {
    const response = await campusApi.searchPlaces({
      latitude: center.latitude,
      longitude: center.longitude,
      coordinate_system: center.coordinate_system,
      keyword, category, radius_m: Number(byId('nearbyRadius').value), limit: 10
    });
    if (revision !== requestRevision) return;
    const places = response.data.places;
    const sourceLabel = response.meta.source === 'mock' ? '演示数据 · ' : '';
    status.textContent = sourceLabel + (places.length ? '找到 ' + places.length + ' 个地点。'
      : '附近暂未找到符合条件的地点，可以尝试扩大搜索范围。');
    places.forEach(appendPlace);
  } catch (error) {
    if (revision !== requestRevision) return;
    const wait = error.details?.retry_after_seconds;
    status.textContent = error.message + (Number.isInteger(wait) && wait >= 0
      ? ' 建议等待 ' + wait + ' 秒后再试。' : '');
  } finally {
    if (revision === requestRevision) button.disabled = false;
  }
});
