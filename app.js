const days = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

const STORAGE_KEY = 'calistheniaApp:v1';
const STORAGE_VERSION = 1;

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createEmptyState() {
  return { version: STORAGE_VERSION, workouts: {}, water: {}, progress: [] };
}

function dateForCurrentWeek(currentDate, currentDay, targetDay) {
  const weekDays = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
  const date = new Date(`${currentDate}T12:00:00`);
  date.setDate(date.getDate() + weekDays.indexOf(targetDay) - weekDays.indexOf(currentDay));
  return localDateKey(date);
}

function migrateLegacyState(state, currentDate, currentDay) {
  const legacyKeys = [];

  try {
    const legacyProgressValue = localStorage.getItem('fit_progress');
    const legacyProgress = JSON.parse(legacyProgressValue || '[]');
    if (Array.isArray(legacyProgress) && legacyProgress.length) {
      state.progress = legacyProgress;
    }
    if (legacyProgressValue !== null) legacyKeys.push('fit_progress');
  } catch {
    // Ignore malformed legacy data and keep the new store usable.
  }

  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) continue;

    const waterMatch = key.match(/^fit_water_(\d{4}-\d{2}-\d{2})$/);
    if (waterMatch) {
      state.water[waterMatch[1]] = Number(localStorage.getItem(key) || 0);
      legacyKeys.push(key);
      continue;
    }

    const workoutMatch = key.match(/^fit_workout_([^_]+)_(\d+)$/);
    if (workoutMatch) {
      const workoutDay = workoutMatch[1];
      const workoutDate = dateForCurrentWeek(currentDate, currentDay, workoutDay);
      state.workouts[workoutDate] ||= {};
      state.workouts[workoutDate][workoutDay] ||= {};
      state.workouts[workoutDate][workoutDay][workoutMatch[2]] = localStorage.getItem(key) === '1';
      legacyKeys.push(key);
    }
  }

  return legacyKeys;
}

function createStorageAdapter(currentDate, currentDay) {
  let state = createEmptyState();
  let legacyKeys = [];

  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored?.version === STORAGE_VERSION) {
      state = { ...createEmptyState(), ...stored };
    } else {
      legacyKeys = migrateLegacyState(state, currentDate, currentDay);
    }
  } catch {
    legacyKeys = migrateLegacyState(state, currentDate, currentDay);
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  save();
  legacyKeys.forEach(key => localStorage.removeItem(key));

  return {
    getWorkout(date, day, index) {
      return state.workouts[date]?.[day]?.[index] === true;
    },
    setWorkout(date, day, index, completed) {
      state.workouts[date] ||= {};
      state.workouts[date][day] ||= {};
      state.workouts[date][day][index] = completed;
      save();
    },
    getWater(date) {
      return Number(state.water[date] || 0);
    },
    setWater(date, glasses) {
      state.water[date] = glasses;
      save();
    },
    getProgress() {
      return [...state.progress];
    },
    setProgress(items) {
      state.progress = items;
      save();
    }
  };
}

const plan = {
  lunes: {
    title: 'Entrenador personal + técnica suave', type: 'Fuerza + técnica',
    exercises: [
      ['Entrenador personal', '17:30–18:30'],
      ['Colgarse de la barra', '3 × 20–40 s'],
      ['Remo australiano suave', '3 × 8–10'],
      ['Plancha', '3 × 30–45 s'],
      ['Movilidad de hombros y espalda', '5–10 min']
    ],
    meals: [
      ['Desayuno','Avena con leche, 1 plátano y 2 huevos revueltos','≈ 550 kcal'],
      ['Comida','Pollo a la plancha, arroz, ensalada variada y 1 fruta','≈ 750 kcal'],
      ['Cena','Tortilla de 3 claras + 1 huevo, patata al horno, verduras y yogur natural','≈ 650 kcal']
    ]
  },
  martes: {
    title: 'Calistenia PUSH + core', type: 'Pecho · hombro · tríceps',
    exercises: [
      ['Flexiones normales','4 × 10–14'],
      ['Fondos en paralelas','3 × 8–12 o técnica limpia'],
      ['Flexiones diamante/inclinadas','3 × 8–12'],
      ['Pike push-ups','3 × 6–10'],
      ['Plancha','3 × 30–45 s'],
      ['Elevaciones de rodillas','3 × 10–15']
    ],
    meals: [
      ['Desayuno','Yogur griego natural, avena, frutos secos y fruta','≈ 500 kcal'],
      ['Comida','Pavo a la plancha, quinoa o arroz, verduras salteadas y fruta','≈ 750 kcal'],
      ['Cena','Salmón al horno, patata asada y ensalada verde','≈ 650 kcal']
    ]
  },
  miércoles: {
    title: 'Entrenador personal + técnica suave', type: 'Fuerza + movilidad',
    exercises: [
      ['Entrenador personal','17:30–18:30'],
      ['Dominadas asistidas/negativas','3 × 5'],
      ['Hollow hold','3 × 20–30 s'],
      ['Remo australiano','3 × 8–10'],
      ['Movilidad y estiramientos','5–10 min']
    ],
    meals: [
      ['Desayuno','3 huevos, 2 tostadas integrales, tomate natural y fruta','≈ 550 kcal'],
      ['Comida','Ternera magra, patata cocida, verduras y fruta','≈ 750 kcal'],
      ['Cena','Pechuga de pollo, arroz basmati y ensalada variada','≈ 650 kcal']
    ]
  },
  jueves: {
    title: 'Calistenia PULL + core', type: 'Espalda · bíceps · core',
    exercises: [
      ['Dominadas','4 series dejando 1–2 repeticiones en reserva'],
      ['Remo australiano','4 × 8–12'],
      ['Dominadas negativas','3 × 4–6'],
      ['Aguante colgado','3 × 20–40 s'],
      ['Elevaciones de rodillas colgado','3 × 8–12']
    ],
    meals: [
      ['Desayuno','Avena con leche, manzana y 2 huevos cocidos','≈ 500 kcal'],
      ['Comida','Lentejas con pechuga de pollo, verduras y fruta','≈ 750 kcal'],
      ['Cena','Tortilla con huevo y claras, pan integral y ensalada','≈ 650 kcal']
    ]
  },
  viernes: {
    title: 'Piernas + abdomen', type: 'Pierna completa · core',
    exercises: [
      ['Sentadillas','4 × 15'],
      ['Zancadas','3 × 10 por pierna'],
      ['Sentadilla búlgara','3 × 8–12 por pierna'],
      ['Puente de glúteos','3 × 15'],
      ['Elevaciones de gemelos','4 × 15–20'],
      ['Elevaciones de piernas','3 × 10–15'],
      ['Plancha','3 × 45 s']
    ],
    meals: [
      ['Desayuno','Yogur griego, avena, plátano y crema de cacahuete','≈ 500 kcal'],
      ['Comida','Pavo a la plancha, pasta integral con tomate casero, verduras y fruta','≈ 750 kcal'],
      ['Cena','Merluza al horno, patata al horno y ensalada variada','≈ 650 kcal']
    ]
  },
  sábado: {
    title: 'Full body calistenia', type: 'Cuerpo completo',
    exercises: [
      ['Dominadas','3 series'],
      ['Fondos en paralelas','3 series'],
      ['Flexiones','3 × 10–15'],
      ['Remo australiano','3 × 10–12'],
      ['Sentadilla búlgara','3 × 10 por pierna'],
      ['Elevaciones de rodillas','3 × 12']
    ],
    meals: [
      ['Desayuno','Tortilla de 2 huevos + 2 claras, aguacate, tomate, tostada integral y fruta','≈ 550 kcal'],
      ['Comida','Pollo al horno, arroz, verduras asadas y fruta','≈ 750 kcal'],
      ['Cena','Atún al natural, ensalada completa con patata, tomate, oliva y huevo + yogur','≈ 650 kcal']
    ]
  },
  domingo: {
    title: 'Recuperación activa', type: 'Caminar · movilidad · descanso',
    exercises: [
      ['Caminar / paseo largo','40–60 min'],
      ['Movilidad general','10–15 min'],
      ['Estiramientos suaves','10 min'],
      ['Descanso y sueño','Prioridad del día']
    ],
    meals: [
      ['Desayuno','Avena con leche, kiwi, frutos secos y 2 huevos cocidos','≈ 500 kcal'],
      ['Comida','Guiso de pollo con verduras y patata + fruta','≈ 750 kcal'],
      ['Cena','Pechuga de pollo a la plancha, ensalada variada y pan integral','≈ 650 kcal']
    ]
  }
};

const todayName = days[new Date().getDay()];
const today = plan[todayName];
const dateKey = localDateKey();
const storage = createStorageAdapter(dateKey, todayName);
document.getElementById('todayLabel').textContent = todayName;
document.getElementById('todayWorkoutTitle').textContent = today.title;
document.getElementById('todayWorkoutBadge').textContent = today.type.toUpperCase();

function renderTodayWorkout() {
  const el = document.getElementById('todayWorkoutList');
  el.innerHTML = today.exercises.map((ex, idx) => {
    const checked = storage.getWorkout(dateKey, todayName, idx);
    return `<label class="check-item ${checked ? 'done' : ''}">
      <input type="checkbox" data-day="${todayName}" data-idx="${idx}" ${checked ? 'checked' : ''}>
      <span class="check-copy"><strong>${ex[0]}</strong><span>${ex[1]}</span></span>
    </label>`;
  }).join('');
  el.querySelectorAll('input[type=checkbox]').forEach(input => input.addEventListener('change', e => {
    storage.setWorkout(dateKey, e.target.dataset.day, e.target.dataset.idx, e.target.checked);
    e.target.closest('.check-item').classList.toggle('done', e.target.checked);
  }));
}
renderTodayWorkout();

document.getElementById('todayMeals').innerHTML = today.meals.map(m => `
  <article class="meal-card"><div class="meal-top"><h4>${m[0]}</h4><span class="meal-kcal">${m[2]}</span></div><p>${m[1]}</p></article>
`).join('');

const weekOrder = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
document.getElementById('weekCards').innerHTML = weekOrder.map(day => `
  <article class="day-card ${day === todayName ? 'current' : ''}">
    <div class="day-head"><div><div class="day-name">${day}</div><div class="day-type">${plan[day].title}</div></div>${day === todayName ? '<span class="status-badge">HOY</span>' : ''}</div>
    <ul>${plan[day].exercises.map(ex => `<li><strong>${ex[0]}</strong> · ${ex[1]}</li>`).join('')}</ul>
  </article>`).join('');

document.getElementById('mealPlanner').innerHTML = weekOrder.map(day => `
  <details class="meal-day" ${day === todayName ? 'open' : ''}>
    <summary><span>${day.charAt(0).toUpperCase()+day.slice(1)}</span><span class="muted">≈ 2.000 kcal</span></summary>
    <div class="meal-day-body">${plan[day].meals.map(m => `<article class="meal-card"><div class="meal-top"><h4>${m[0]}</h4><span class="meal-kcal">${m[2]}</span></div><p>${m[1]}</p></article>`).join('')}</div>
  </details>`).join('');

// Navigation
const navButtons = [...document.querySelectorAll('.nav-btn')];
const screens = [...document.querySelectorAll('.screen')];
function showScreen(target) {
  navButtons.forEach(button => {
    const isActive = button.dataset.target === target;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-current', isActive ? 'page' : 'false');
  });
  screens.forEach(screen => screen.classList.toggle('active', screen.dataset.screen === target));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top:0, behavior: reduceMotion ? 'auto' : 'smooth'});
}
navButtons.forEach(button => button.addEventListener('click', () => showScreen(button.dataset.target)));
document.querySelector('.avatar').addEventListener('click', () => showScreen('perfil'));
showScreen('hoy');

// Water tracker per date
let water = storage.getWater(dateKey);
const waterValue = document.getElementById('waterValue');
function updateWater(v){ water=Math.max(0, Math.min(20,v)); storage.setWater(dateKey, water); waterValue.textContent=water; }
updateWater(water);
document.getElementById('waterPlus').onclick = () => updateWater(water+1);
document.getElementById('waterMinus').onclick = () => updateWater(water-1);

// Progress
const form = document.getElementById('progressForm');
const dateInput = document.getElementById('progressDate');
dateInput.value = dateKey;
function renderProgress(){
  const items = storage.getProgress().sort((a,b) => b.date.localeCompare(a.date));
  const latest = items[0];
  const latestEl = document.getElementById('latestStats');
  latestEl.innerHTML = latest ? `
    <div class="stat-card"><span>Último peso</span><strong>${latest.weight || '—'}${latest.weight ? ' kg':''}</strong></div>
    <div class="stat-card"><span>Última cintura</span><strong>${latest.waist || '—'}${latest.waist ? ' cm':''}</strong></div>
    <div class="stat-card"><span>Flexiones</span><strong>${latest.pushups || '—'}</strong></div>
    <div class="stat-card"><span>Dominadas</span><strong>${latest.pullups || '—'}</strong></div>` : '<p class="muted">Aún no hay registros. Añade el primero arriba.</p>';
  document.getElementById('progressHistory').innerHTML = items.length ? items.slice(0,12).map(i => `
    <div class="history-row"><span>${i.date}</span><span>${i.weight || '—'} kg</span><span>${i.waist || '—'} cm</span><span>${i.pushups || '—'} flex</span><span>${i.pullups || '—'} dom</span></div>`).join('') : '';
}
form.addEventListener('submit', e => {
  e.preventDefault();
  const item = {
    date: dateInput.value,
    weight: document.getElementById('progressWeight').value,
    waist: document.getElementById('progressWaist').value,
    pushups: document.getElementById('progressPushups').value,
    pullups: document.getElementById('progressPullups').value
  };
  let items = storage.getProgress().filter(x => x.date !== item.date);
  items.push(item);
  storage.setProgress(items);
  renderProgress();
  form.reset(); dateInput.value = dateKey;
});
renderProgress();

// PWA install
let deferredPrompt;
const installBtn = document.getElementById('installBtn');
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e; installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null; installBtn.hidden = true;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
