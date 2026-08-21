const days = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const weekOrder = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];

const STORAGE_KEY = 'calistheniaApp:v1';
const STORAGE_VERSION = 1;

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createEmptyState() {
  return { version: STORAGE_VERSION, workouts: {}, water: {}, progress: [], outbox: [], settings: { theme: 'orange', importedForUsers: {} } };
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
      const emptyState = createEmptyState();
      state = {
        ...emptyState, ...stored,
        outbox: Array.isArray(stored.outbox) ? stored.outbox : [],
        settings: { ...emptyState.settings, ...stored.settings, importedForUsers: stored.settings?.importedForUsers || {} }
      };
    } else {
      legacyKeys = migrateLegacyState(state, currentDate, currentDay);
    }
  } catch {
    legacyKeys = migrateLegacyState(state, currentDate, currentDay);
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function enqueue(operation) {
    const key = operation.key;
    state.outbox = state.outbox.filter(item => item.key !== key);
    state.outbox.push({ ...operation, id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}` });
    save();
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
      enqueue({ key: `workout:${date}:${day}:${index}`, type: 'workout', date, day, index: Number(index), completed });
      save();
    },
    getWater(date) {
      return Number(state.water[date] || 0);
    },
    setWater(date, glasses) {
      state.water[date] = glasses;
      enqueue({ key: `water:${date}`, type: 'water', date, glasses });
      save();
    },
    getProgress() {
      return [...state.progress];
    },
    setProgress(items, changedItem) {
      state.progress = items;
      if (changedItem) enqueue({
        key: `progress:${changedItem.date}`, type: 'progress', date: changedItem.date,
        weight: changedItem.weight === '' ? null : Number(changedItem.weight),
        waist: changedItem.waist === '' ? null : Number(changedItem.waist),
        pushups: changedItem.pushups === '' ? null : Number(changedItem.pushups),
        pullups: changedItem.pullups === '' ? null : Number(changedItem.pullups)
      });
      save();
    },
    getTheme() {
      return state.settings.theme;
    },
    setTheme(theme) {
      state.settings.theme = theme;
      save();
    },
    exportSnapshot() {
      const workouts = [];
      Object.entries(state.workouts).forEach(([date, daysByName]) => {
        Object.entries(daysByName).forEach(([day, exercises]) => {
          Object.entries(exercises).forEach(([index, completed]) => {
            workouts.push({ date, day, index: Number(index), completed: Boolean(completed) });
          });
        });
      });
      return {
        workouts,
        water: Object.entries(state.water).map(([date, glasses]) => ({ date, glasses: Number(glasses) })),
        progress: state.progress.map(item => ({
          date: item.date,
          weight: item.weight === '' || item.weight == null ? null : Number(item.weight),
          waist: item.waist === '' || item.waist == null ? null : Number(item.waist),
          pushups: item.pushups === '' || item.pushups == null ? null : Number(item.pushups),
          pullups: item.pullups === '' || item.pullups == null ? null : Number(item.pullups)
        }))
      };
    },
    replaceRemoteState(remote) {
      const workouts = {};
      remote.workouts.forEach(item => {
        workouts[item.date] ||= {};
        workouts[item.date][item.day] ||= {};
        workouts[item.date][item.day][item.index] = Boolean(item.completed);
      });
      state.workouts = workouts;
      state.water = Object.fromEntries(remote.water.map(item => [item.date, Number(item.glasses)]));
      state.progress = remote.progress.map(item => ({
        date: item.date, weight: item.weight ?? '', waist: item.waist ?? '',
        pushups: item.pushups ?? '', pullups: item.pullups ?? ''
      }));
      save();
    },
    getOutbox() {
      return state.outbox.map(item => ({ ...item }));
    },
    acknowledgeOutbox(ids) {
      const acknowledged = new Set(ids);
      state.outbox = state.outbox.filter(item => !acknowledged.has(item.id));
      save();
    },
    wasImportedFor(userId) {
      return state.settings.importedForUsers[userId] === true;
    },
    markImportedFor(userId) {
      state.settings.importedForUsers[userId] = true;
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
      ['Desayuno','Avena con leche, 1 plátano y 2 huevos revueltos','≈ 550 kcal','Avena 50 g · leche 200 ml · plátano 100 g · huevos 2 uds (≈ 120 g)'],
      ['Comida','Pollo a la plancha, arroz, ensalada variada y 1 fruta','≈ 750 kcal','Pollo 180 g · arroz 80 g en seco · ensalada 200 g · aceite de oliva 10 g · fruta 150 g'],
      ['Cena','Tortilla de 3 claras + 1 huevo, patata al horno, verduras y yogur natural','≈ 650 kcal','Claras 100 g + 1 huevo (≈ 60 g) · patata 350 g · verduras 250 g · aceite 10 g · yogur 125 g']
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
      ['Desayuno','Yogur griego natural, avena, frutos secos y fruta','≈ 500 kcal','Yogur griego 250 g · avena 50 g · frutos secos 20 g · fruta 150 g'],
      ['Comida','Pavo a la plancha, quinoa o arroz, verduras salteadas y fruta','≈ 750 kcal','Pavo 180 g · quinoa o arroz 85 g en seco · verduras 250 g · aceite 10 g · fruta 150 g'],
      ['Cena','Salmón al horno, patata asada y ensalada verde','≈ 650 kcal','Salmón 180 g · patata 300 g · ensalada 200 g · aceite de oliva 10 g']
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
      ['Desayuno','3 huevos, 2 tostadas integrales, tomate natural y fruta','≈ 550 kcal','Huevos 3 uds (≈ 180 g) · pan integral 80 g · tomate 150 g · fruta 150 g'],
      ['Comida','Ternera magra, patata cocida, verduras y fruta','≈ 750 kcal','Ternera magra 180 g · patata 350 g · verduras 250 g · aceite 10 g · fruta 150 g'],
      ['Cena','Pechuga de pollo, arroz basmati y ensalada variada','≈ 650 kcal','Pollo 180 g · arroz basmati 75 g en seco · ensalada 250 g · aceite de oliva 10 g']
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
      ['Desayuno','Avena con leche, manzana y 2 huevos cocidos','≈ 500 kcal','Avena 45 g · leche 200 ml · manzana 150 g · huevos 2 uds (≈ 120 g)'],
      ['Comida','Lentejas con pechuga de pollo, verduras y fruta','≈ 750 kcal','Lentejas 90 g en seco · pollo 160 g · verduras 250 g · aceite 10 g · fruta 150 g'],
      ['Cena','Tortilla con huevo y claras, pan integral y ensalada','≈ 650 kcal','Huevos 2 uds (≈ 120 g) + claras 150 g · pan integral 100 g · ensalada 250 g · aceite 10 g']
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
      ['Desayuno','Yogur griego, avena, plátano y crema de cacahuete','≈ 500 kcal','Yogur griego 200 g · avena 45 g · plátano 120 g · crema de cacahuete 20 g'],
      ['Comida','Pavo a la plancha, pasta integral con tomate casero, verduras y fruta','≈ 750 kcal','Pavo 180 g · pasta integral 85 g en seco · tomate 150 g · verduras 200 g · aceite 10 g · fruta 150 g'],
      ['Cena','Merluza al horno, patata al horno y ensalada variada','≈ 650 kcal','Merluza 220 g · patata 350 g · ensalada 250 g · aceite de oliva 15 g']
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
      ['Desayuno','Tortilla de 2 huevos + 2 claras, aguacate, tomate, tostada integral y fruta','≈ 550 kcal','Huevos 2 uds (≈ 120 g) + claras 70 g · aguacate 60 g · tomate 120 g · pan integral 60 g · fruta 150 g'],
      ['Comida','Pollo al horno, arroz, verduras asadas y fruta','≈ 750 kcal','Pollo 200 g · arroz 85 g en seco · verduras 250 g · aceite 10 g · fruta 150 g'],
      ['Cena','Atún al natural, ensalada completa con patata, tomate, oliva y huevo + yogur','≈ 650 kcal','Atún escurrido 160 g · patata 300 g · tomate y hojas 200 g · aceitunas 30 g · huevo 1 ud · yogur 125 g']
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
      ['Desayuno','Avena con leche, kiwi, frutos secos y 2 huevos cocidos','≈ 500 kcal','Avena 45 g · leche 200 ml · kiwi 150 g · frutos secos 15 g · huevos 2 uds (≈ 120 g)'],
      ['Comida','Guiso de pollo con verduras y patata + fruta','≈ 750 kcal','Pollo 200 g · patata 350 g · verduras 300 g · aceite 15 g · fruta 150 g'],
      ['Cena','Pechuga de pollo a la plancha, ensalada variada y pan integral','≈ 650 kcal','Pollo 200 g · ensalada 300 g · pan integral 100 g · aceite de oliva 15 g']
    ]
  }
};

const exerciseArt = {
  'Dominadas': ['upper', 0, 0],
  'Colgarse de la barra': ['upper', 1, 0],
  'Aguante colgado': ['upper', 1, 0],
  'Remo australiano': ['upper', 2, 0],
  'Remo australiano suave': ['upper', 2, 0],
  'Dominadas asistidas/negativas': ['upper', 0, 1],
  'Dominadas negativas': ['upper', 1, 1],
  'Fondos en paralelas': ['upper', 2, 1],
  'Flexiones normales': ['upper', 0, 2],
  'Flexiones': ['upper', 0, 2],
  'Flexiones diamante/inclinadas': ['upper', 1, 2],
  'Pike push-ups': ['upper', 2, 2],
  'Plancha': ['core', 0, 0],
  'Hollow hold': ['core', 1, 0],
  'Elevaciones de rodillas': ['core', 2, 0],
  'Elevaciones de rodillas colgado': ['core', 0, 1],
  'Sentadillas': ['core', 1, 1],
  'Zancadas': ['core', 2, 1],
  'Sentadilla búlgara': ['core', 0, 2],
  'Puente de glúteos': ['core', 1, 2],
  'Elevaciones de gemelos': ['core', 2, 2],
  'Elevaciones de piernas': ['recovery', 0, 0],
  'Movilidad de hombros y espalda': ['recovery', 1, 0],
  'Movilidad general': ['recovery', 2, 0],
  'Movilidad y estiramientos': ['recovery', 0, 1],
  'Estiramientos suaves': ['recovery', 2, 2],
  'Caminar / paseo largo': ['recovery', 1, 1],
  'Entrenador personal': ['recovery', 2, 1],
  'Descanso y sueño': ['recovery', 0, 2]
};

const exerciseGuides = {
  'Entrenador personal': { summary: 'Sesión guiada de fuerza y técnica. Prioriza las indicaciones y correcciones del entrenador.', steps: ['Comenta cómo te encuentras y cualquier molestia antes de empezar.', 'Haz el calentamiento y los ejercicios con la carga que te indique.', 'Registra al terminar qué ejercicios hiciste y cómo te sentiste.'], cue: 'No añadas otra sesión intensa el mismo día.' },
  'Colgarse de la barra': { summary: 'Agarre y control escapular con el cuerpo suspendido de una barra.', steps: ['Agarra la barra algo más ancho que los hombros.', 'Deja los brazos extendidos y mantén abdomen y glúteos activos.', 'Respira con calma durante el tiempo marcado y baja con control.'], cue: 'Evita balancearte o aguantar la respiración.' },
  'Aguante colgado': { summary: 'Trabajo isométrico de agarre, hombros y estabilidad corporal.', steps: ['Cuelga con ambas manos y brazos estirados.', 'Separa ligeramente los hombros de las orejas sin doblar los codos.', 'Mantén piernas juntas, abdomen firme y respiración continua.'], cue: 'Detente si aparece dolor agudo en hombro, codo o mano.' },
  'Remo australiano': { summary: 'Tirón horizontal para espalda y bíceps con los pies apoyados.', steps: ['Colócate bajo una barra baja con el cuerpo formando una línea recta.', 'Lleva el pecho hacia la barra juntando los omóplatos.', 'Pausa arriba y extiende los brazos lentamente sin perder la postura.'], cue: 'No dejes caer la cadera ni adelantes la cabeza.' },
  'Remo australiano suave': { summary: 'Versión ligera del remo horizontal para practicar la técnica sin llegar al fallo.', steps: ['Usa una barra más alta para reducir la dificultad.', 'Mantén talones apoyados y cuerpo alineado.', 'Tira del pecho hacia la barra y vuelve despacio.'], cue: 'Termina cada serie con varias repeticiones posibles en reserva.' },
  'Dominadas': { summary: 'Tirón vertical en barra para espalda, brazos y control corporal.', steps: ['Empieza colgado con abdomen y glúteos activos.', 'Baja los hombros y lleva el pecho hacia la barra.', 'Supera la barra con la barbilla y desciende hasta extender los brazos con control.'], cue: 'Evita impulsarte con las piernas o encoger los hombros.' },
  'Dominadas asistidas/negativas': { summary: 'Progresión para construir fuerza de dominada con ayuda y descensos lentos.', steps: ['Usa banda o apoyo para subir con una postura estable.', 'Llega arriba con el pecho cerca de la barra.', 'Reduce la ayuda o baja durante 3–5 segundos manteniendo el control.'], cue: 'La banda debe ayudarte, no lanzarte hacia arriba.' },
  'Dominadas negativas': { summary: 'Trabajo excéntrico: se comienza arriba y se controla únicamente la bajada.', steps: ['Sube a un apoyo hasta dejar la barbilla sobre la barra.', 'Retira los pies y mantén el cuerpo firme.', 'Baja uniformemente durante 3–5 segundos hasta extender los brazos.'], cue: 'No saltes para iniciar ni caigas al final del recorrido.' },
  'Fondos en paralelas': { summary: 'Empuje en barras paralelas para pecho, tríceps y hombros.', steps: ['Apóyate con brazos extendidos y hombros alejados de las orejas.', 'Inclina ligeramente el torso y baja flexionando los codos.', 'Empuja hasta volver arriba sin bloquear con violencia.'], cue: 'Baja sólo hasta un rango cómodo para tus hombros.' },
  'Flexiones normales': { summary: 'Empuje horizontal con el cuerpo alineado desde la cabeza hasta los talones.', steps: ['Coloca las manos algo más abiertas que los hombros.', 'Activa abdomen y glúteos y baja el pecho entre las manos.', 'Empuja el suelo hasta extender los brazos mientras expulsas el aire.'], cue: 'No hundas la zona lumbar ni abras los codos por completo.' },
  'Flexiones': { summary: 'Empuje horizontal para pecho, hombros, tríceps y core.', steps: ['Manos bajo o ligeramente fuera de los hombros.', 'Baja todo el cuerpo como una sola pieza.', 'Empuja hasta arriba manteniendo abdomen y glúteos firmes.'], cue: 'Si pierdes la línea corporal, eleva las manos sobre una barra.' },
  'Flexiones diamante/inclinadas': { summary: 'Flexión con énfasis en tríceps; la inclinación permite ajustar la dificultad.', steps: ['Apoya las manos juntas o cercanas sobre el suelo o una barra alta.', 'Mantén los codos próximos al cuerpo al descender.', 'Empuja sin perder la alineación de tronco y piernas.'], cue: 'Separa un poco las manos si notas presión incómoda en las muñecas.' },
  'Pike push-ups': { summary: 'Empuje vertical de peso corporal orientado a fortalecer los hombros.', steps: ['Forma una V invertida elevando la cadera.', 'Flexiona los codos y acerca la cabeza al suelo por delante de las manos.', 'Empuja el suelo y vuelve a la V manteniendo la cadera alta.'], cue: 'No conviertas el movimiento en una flexión normal bajando la cadera.' },
  'Plancha': { summary: 'Isométrico de core para resistir la extensión de la zona lumbar.', steps: ['Apoya antebrazos con codos debajo de los hombros.', 'Estira las piernas y contrae abdomen y glúteos.', 'Mantén una línea recta mientras respiras de forma corta y controlada.'], cue: 'Finaliza la serie cuando la cadera empiece a caer.' },
  'Hollow hold': { summary: 'Posición de core con la espalda baja pegada al suelo.', steps: ['Túmbate boca arriba y lleva las costillas hacia la pelvis.', 'Despega hombros y piernas sin levantar la zona lumbar.', 'Mantén la posición y respira; flexiona rodillas si es demasiado difícil.'], cue: 'La espalda baja debe permanecer en contacto con el suelo.' },
  'Elevaciones de rodillas': { summary: 'Ejercicio de abdomen tumbado que acerca las rodillas al pecho.', steps: ['Túmbate con la espalda apoyada y rodillas flexionadas.', 'Lleva las rodillas hacia el pecho enrollando ligeramente la pelvis.', 'Baja despacio sin arquear la zona lumbar.'], cue: 'No uses impulso ni tires del cuello.' },
  'Elevaciones de rodillas colgado': { summary: 'Trabajo de core suspendido, elevando las rodillas sin balanceo.', steps: ['Cuelga de la barra con hombros activos.', 'Lleva las rodillas hacia el pecho contrayendo el abdomen.', 'Baja lentamente hasta quedar estable antes de repetir.'], cue: 'Reduce el rango si el cuerpo empieza a balancearse.' },
  'Sentadillas': { summary: 'Patrón básico de piernas y cadera con el peso corporal.', steps: ['Separa los pies aproximadamente al ancho de los hombros.', 'Lleva la cadera atrás y abajo mientras las rodillas siguen la dirección de los pies.', 'Empuja el suelo para subir y termina erguido.'], cue: 'Mantén todo el pie apoyado y el pecho estable.' },
  'Zancadas': { summary: 'Trabajo unilateral de piernas dando un paso al frente.', steps: ['Da un paso suficientemente largo y mantén el tronco erguido.', 'Baja ambas rodillas de forma controlada.', 'Empuja con el pie delantero para volver y alterna el lado.'], cue: 'Evita que la rodilla delantera caiga hacia dentro.' },
  'Sentadilla búlgara': { summary: 'Sentadilla unilateral con el pie trasero elevado.', steps: ['Coloca el empeine trasero sobre un banco y adelanta el otro pie.', 'Baja la cadera verticalmente manteniendo estable la rodilla delantera.', 'Empuja con todo el pie delantero para subir.'], cue: 'Ajusta la distancia al banco antes de empezar la serie.' },
  'Puente de glúteos': { summary: 'Extensión de cadera desde el suelo para glúteos y cadena posterior.', steps: ['Túmbate con rodillas flexionadas y pies cerca de la cadera.', 'Empuja con los talones y eleva la pelvis.', 'Contrae glúteos arriba y baja sin dejar caer el cuerpo.'], cue: 'No arquees la espalda para ganar altura.' },
  'Elevaciones de gemelos': { summary: 'Flexión plantar para fortalecer las pantorrillas.', steps: ['Apoya el antepié y mantén rodillas extendidas sin bloquearlas.', 'Sube los talones todo lo posible y pausa arriba.', 'Baja lentamente hasta sentir un estiramiento cómodo.'], cue: 'Usa un apoyo para equilibrarte, no para impulsarte.' },
  'Elevaciones de piernas': { summary: 'Ejercicio de abdomen tumbado con las piernas extendidas.', steps: ['Túmbate y pega la espalda baja al suelo.', 'Eleva las piernas juntas hasta un ángulo cómodo.', 'Bájalas despacio sin permitir que se arquee la zona lumbar.'], cue: 'Flexiona las rodillas si no puedes mantener la espalda apoyada.' },
  'Movilidad de hombros y espalda': { summary: 'Movimientos suaves para preparar hombros, escápulas y columna torácica.', steps: ['Haz círculos de hombros lentos en ambas direcciones.', 'Alterna elevación y descenso de brazos sin forzar.', 'Añade rotaciones torácicas suaves manteniendo la cadera estable.'], cue: 'Busca amplitud cómoda, no dolor ni rebotes.' },
  'Movilidad general': { summary: 'Secuencia suave para mover las articulaciones principales y recuperar.', steps: ['Realiza círculos controlados de tobillos, cadera y hombros.', 'Alterna zancadas suaves con rotación torácica.', 'Termina con respiración lenta y movimientos fluidos.'], cue: 'No conviertas la sesión de recuperación en un entrenamiento intenso.' },
  'Movilidad y estiramientos': { summary: 'Vuelta a la calma con movilidad activa y estiramientos cómodos.', steps: ['Respira lento durante uno o dos minutos.', 'Mueve hombros, espalda y cadera con control.', 'Mantén estiramientos suaves 20–30 segundos sin rebotes.'], cue: 'La sensación debe ser de tensión ligera, nunca dolor.' },
  'Estiramientos suaves': { summary: 'Trabajo relajado para reducir tensión sin buscar rangos máximos.', steps: ['Elige posiciones estables para piernas, pecho y espalda.', 'Entra lentamente hasta notar una tensión leve.', 'Respira y mantén 20–30 segundos antes de cambiar.'], cue: 'Evita rebotes y no fuerces una articulación fría.' },
  'Caminar / paseo largo': { summary: 'Actividad aeróbica ligera para favorecer la recuperación y el gasto diario.', steps: ['Empieza cinco minutos a ritmo cómodo.', 'Mantén un paso vivo que permita hablar con frases completas.', 'Reduce el ritmo los últimos minutos y termina relajado.'], cue: 'Usa calzado cómodo e hidrátate si hace calor.' },
  'Descanso y sueño': { summary: 'Día dedicado a recuperar para asimilar el entrenamiento semanal.', steps: ['Evita añadir una sesión fuerte.', 'Mantén horarios de sueño regulares y una cena que puedas digerir bien.', 'Anota fatiga o molestias que deban condicionar la semana siguiente.'], cue: 'La recuperación también forma parte del plan.' }
};

const exerciseTiming = {
  'Entrenador personal': { tempo: 'Según indique el entrenador', between: 'Según indique el entrenador', next: '2 min o lo que indique el entrenador' },
  'Colgarse de la barra': { tempo: 'Mantén 20–40 s respirando', between: '60–90 s', next: '90 s' },
  'Aguante colgado': { tempo: 'Mantén 20–40 s respirando', between: '60–90 s', next: '90 s' },
  'Remo australiano': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '90–120 s', next: '2 min' },
  'Remo australiano suave': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '60–90 s', next: '90 s' },
  'Dominadas': { tempo: '1–2 s subir · 1 s arriba · 2–3 s bajar', between: '2–3 min', next: '2–3 min' },
  'Dominadas asistidas/negativas': { tempo: 'Subida asistida · bajada de 3–5 s', between: '90–150 s', next: '2 min' },
  'Dominadas negativas': { tempo: 'Bajada controlada de 3–5 s', between: '90–150 s', next: '2 min' },
  'Fondos en paralelas': { tempo: '2 s bajar · pausa breve · 1 s subir', between: '2–3 min', next: '2 min' },
  'Flexiones normales': { tempo: '2 s bajar · pausa breve · 1 s subir', between: '90–120 s', next: '2 min' },
  'Flexiones': { tempo: '2 s bajar · pausa breve · 1 s subir', between: '90–120 s', next: '2 min' },
  'Flexiones diamante/inclinadas': { tempo: '2 s bajar · pausa breve · 1 s subir', between: '90–120 s', next: '2 min' },
  'Pike push-ups': { tempo: '2 s bajar · pausa breve · 1–2 s subir', between: '90–120 s', next: '2 min' },
  'Plancha': { tempo: 'Mantén la posición y respira', between: '45–75 s', next: '60–90 s' },
  'Hollow hold': { tempo: 'Mantén 20–30 s respirando', between: '45–75 s', next: '60–90 s' },
  'Elevaciones de rodillas': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '45–75 s', next: '60–90 s' },
  'Elevaciones de rodillas colgado': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '60–90 s', next: '90 s' },
  'Sentadillas': { tempo: '2–3 s bajar · 1 s subir', between: '90–120 s', next: '2 min' },
  'Zancadas': { tempo: '2 s bajar · 1 s subir', between: '90–120 s', next: '2 min' },
  'Sentadilla búlgara': { tempo: '2–3 s bajar · 1–2 s subir', between: '90–120 s', next: '2 min' },
  'Puente de glúteos': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '60–90 s', next: '90 s' },
  'Elevaciones de gemelos': { tempo: '1 s subir · 1 s arriba · 2 s bajar', between: '60–90 s', next: '90 s' },
  'Elevaciones de piernas': { tempo: '1–2 s subir · 2–3 s bajar', between: '60–75 s', next: '90 s' },
  'Movilidad de hombros y espalda': { tempo: 'Movimientos lentos de 5–8 s', between: 'Sin descanso fijo', next: 'Pasa al siguiente con calma' },
  'Movilidad general': { tempo: 'Movimientos lentos y continuos', between: 'Sin descanso fijo', next: 'Pasa al siguiente con calma' },
  'Movilidad y estiramientos': { tempo: 'Mantén cada posición 20–30 s', between: '15–30 s si lo necesitas', next: 'Pasa al siguiente con calma' },
  'Estiramientos suaves': { tempo: 'Mantén cada posición 20–30 s', between: '15–30 s si lo necesitas', next: 'Pasa al siguiente con calma' },
  'Caminar / paseo largo': { tempo: 'Ritmo continuo que permita conversar', between: 'No hay series', next: '5 min suaves para terminar' },
  'Descanso y sueño': { tempo: 'No aplica', between: 'No hay series', next: 'No aplica' }
};

function renderExerciseArt(name, compact = false) {
  const [sheet, column, row] = exerciseArt[name] || ['recovery', 1, 2];
  return `<span class="exercise-media sheet-${sheet} ${compact ? 'compact' : ''}" style="--sprite-column:${column};--sprite-row:${row}" role="img" aria-label="Ilustración de ${name}"></span>`;
}

function renderExerciseInfoButton(name) {
  return `<button class="exercise-info-btn" type="button" data-exercise="${name}" aria-label="Ver cómo hacer ${name}">i</button>`;
}

function renderMealCard(meal) {
  return `<article class="meal-card">
    <div class="meal-top"><h4>${meal[0]}</h4><span class="meal-kcal">${meal[2]}</span></div>
    <p>${meal[1]}</p>
    <p class="meal-portions"><span>CANTIDADES</span>${meal[3]}</p>
  </article>`;
}

const todayName = days[new Date().getDay()];
const dateKey = localDateKey();
const storage = createStorageAdapter(dateKey, todayName);
let selectedDayName = todayName;
let selectedDateKey = dateKey;
const availableThemes = ['orange', 'lila', 'verde', 'azul'];

function applyTheme(theme, persist = false) {
  const selectedTheme = availableThemes.includes(theme) ? theme : 'orange';
  document.documentElement.dataset.theme = selectedTheme;
  document.querySelectorAll('input[name="appTheme"]').forEach(input => {
    input.checked = input.value === selectedTheme;
  });
  if (persist) storage.setTheme(selectedTheme);
  return selectedTheme;
}

applyTheme(storage.getTheme());

function selectedDate() {
  return new Date(`${selectedDateKey}T12:00:00`);
}

function renderWeekStrip() {
  const currentDate = new Date();
  const currentIndex = (currentDate.getDay() + 6) % 7;
  const monday = new Date(currentDate);
  monday.setDate(currentDate.getDate() - currentIndex);
  const shortDays = ['L','M','X','J','V','S','D'];

  document.getElementById('weekStrip').innerHTML = weekOrder.map((day, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const isToday = day === todayName;
    const isSelected = day === selectedDayName;
    return `<button class="week-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" type="button" data-day="${day}" aria-pressed="${isSelected}" aria-label="Ver ${day} ${date.getDate()}: entrenamiento y comidas" ${isToday ? 'aria-current="date"' : ''}>
      <span>${shortDays[index]}</span><strong>${date.getDate()}</strong>
    </button>`;
  }).join('');

  document.querySelectorAll('#weekStrip .week-day').forEach(button => {
    button.addEventListener('click', () => selectDay(button.dataset.day));
  });
}

function updateWorkoutProgress() {
  const inputs = [...document.querySelectorAll('#todayWorkoutList input[type=checkbox]')];
  const completed = inputs.filter(input => input.checked).length;
  const percentage = inputs.length ? Math.round((completed / inputs.length) * 100) : 0;
  document.getElementById('todayCompletion').textContent = `${percentage}%`;
  document.getElementById('heroProgressBar').style.width = `${percentage}%`;
  document.getElementById('workoutProgressBar').style.width = `${percentage}%`;
  document.getElementById('heroStatus').textContent = percentage === 100 ? 'COMPLETADA' : percentage > 0 ? 'EN CURSO' : 'POR EMPEZAR';
}

function renderTodayWorkout() {
  const selectedPlan = plan[selectedDayName];
  const el = document.getElementById('todayWorkoutList');
  el.innerHTML = selectedPlan.exercises.map((ex, idx) => {
    const checked = storage.getWorkout(selectedDateKey, selectedDayName, idx);
    const timing = exerciseTiming[ex[0]];
    return `<div class="check-item ${checked ? 'done' : ''}">
      ${renderExerciseArt(ex[0])}
      <input type="checkbox" data-date="${selectedDateKey}" data-day="${selectedDayName}" data-idx="${idx}" aria-label="Marcar ${ex[0]} como completado el ${selectedDayName}" ${checked ? 'checked' : ''}>
      <span class="check-copy"><strong>${ex[0]}</strong><span class="exercise-target">${ex[1]}</span><span class="exercise-rest">Descanso: ${timing.between}</span></span>
      ${renderExerciseInfoButton(ex[0])}
    </div>`;
  }).join('');
  el.querySelectorAll('input[type=checkbox]').forEach(input => input.addEventListener('change', e => {
    storage.setWorkout(e.target.dataset.date, e.target.dataset.day, e.target.dataset.idx, e.target.checked);
    e.target.closest('.check-item').classList.toggle('done', e.target.checked);
    updateWorkoutProgress();
    scheduleProgressSync();
  }));
  updateWorkoutProgress();
}

function renderSelectedDay() {
  const selectedPlan = plan[selectedDayName];
  const viewingToday = selectedDayName === todayName;
  const dayDate = selectedDate();
  document.getElementById('dayHeading').textContent = viewingToday ? `Hoy, ${selectedDayName}` : `Plan del ${selectedDayName}`;
  document.getElementById('sessionPill').textContent = viewingToday ? 'SESIÓN DE HOY' : `SESIÓN DEL ${selectedDayName.toUpperCase()}`;
  document.getElementById('todayWorkoutTitle').textContent = selectedPlan.title;
  document.getElementById('todayWorkoutBadge').textContent = viewingToday ? 'HOY' : `${selectedDayName.slice(0, 3).toUpperCase()} ${dayDate.getDate()}`;
  document.getElementById('heroWorkoutTitle').textContent = selectedPlan.title;
  document.getElementById('heroWorkoutType').textContent = selectedPlan.type;
  document.getElementById('todayExerciseCount').textContent = selectedPlan.exercises.length;
  document.getElementById('todayLongDate').textContent = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long'
  }).format(dayDate);
  document.getElementById('returnTodayBtn').hidden = viewingToday;
  document.getElementById('todayMeals').innerHTML = selectedPlan.meals.map(renderMealCard).join('');
  renderTodayWorkout();
  water = storage.getWater(selectedDateKey);
  waterValue.textContent = water;
}

function selectDay(day) {
  if (!plan[day]) return;
  selectedDayName = day;
  selectedDateKey = dateForCurrentWeek(dateKey, todayName, day);
  renderWeekStrip();
  renderSelectedDay();
}

document.getElementById('weekCards').innerHTML = weekOrder.map(day => `
  <article class="day-card ${day === todayName ? 'current' : ''}">
    <div class="day-head"><div><div class="day-name">${day}</div><div class="day-type">${plan[day].title}</div></div>${day === todayName ? '<span class="status-badge">HOY</span>' : ''}</div>
    <div class="week-exercise-list">${plan[day].exercises.map(ex => `<div class="week-exercise">${renderExerciseArt(ex[0], true)}<span><strong>${ex[0]}</strong><small>${ex[1]}</small><small class="exercise-rest">Descanso: ${exerciseTiming[ex[0]].between}</small></span>${renderExerciseInfoButton(ex[0])}</div>`).join('')}</div>
  </article>`).join('');

document.getElementById('mealPlanner').innerHTML = weekOrder.map(day => `
  <details class="meal-day" ${day === todayName ? 'open' : ''}>
    <summary><span>${day.charAt(0).toUpperCase()+day.slice(1)}</span><span class="muted">≈ 2.000 kcal</span></summary>
    <div class="meal-day-body">${plan[day].meals.map(renderMealCard).join('')}</div>
  </details>`).join('');

const exerciseDialog = document.getElementById('exerciseDialog');
function openExerciseGuide(name) {
  const guide = exerciseGuides[name];
  if (!guide) return;
  document.getElementById('exerciseDialogArt').innerHTML = renderExerciseArt(name);
  document.getElementById('exerciseDialogTitle').textContent = name;
  document.getElementById('exerciseDialogSummary').textContent = guide.summary;
  document.getElementById('exerciseDialogSteps').innerHTML = guide.steps.map(step => `<li>${step}</li>`).join('');
  document.getElementById('exerciseDialogCue').textContent = guide.cue;
  document.getElementById('exerciseDialogTempo').textContent = exerciseTiming[name].tempo;
  document.getElementById('exerciseDialogSeriesRest').textContent = exerciseTiming[name].between;
  document.getElementById('exerciseDialogNextRest').textContent = exerciseTiming[name].next;
  exerciseDialog.showModal();
  document.body.classList.add('modal-open');
}

document.addEventListener('click', event => {
  const infoButton = event.target.closest('.exercise-info-btn');
  if (infoButton) openExerciseGuide(infoButton.dataset.exercise);
});
exerciseDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
exerciseDialog.addEventListener('click', event => {
  if (event.target === exerciseDialog) exerciseDialog.close();
});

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
  document.getElementById('weekStrip').hidden = target !== 'hoy';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top:0, behavior: reduceMotion ? 'auto' : 'smooth'});
}
navButtons.forEach(button => button.addEventListener('click', () => showScreen(button.dataset.target)));
document.querySelector('.avatar').addEventListener('click', () => showScreen('perfil'));
document.getElementById('startWorkoutBtn').addEventListener('click', () => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('workoutSection').scrollIntoView({behavior: reduceMotion ? 'auto' : 'smooth', block: 'start'});
});
showScreen('hoy');

// Water tracker per date
let water = storage.getWater(dateKey);
const waterValue = document.getElementById('waterValue');
function updateWater(v){
  water=Math.max(0, Math.min(20,v));
  storage.setWater(selectedDateKey, water);
  waterValue.textContent=water;
  scheduleProgressSync();
}
waterValue.textContent=water;
document.getElementById('waterPlus').onclick = () => updateWater(water+1);
document.getElementById('waterMinus').onclick = () => updateWater(water-1);
document.getElementById('returnTodayBtn').addEventListener('click', () => selectDay(todayName));
renderWeekStrip();
renderSelectedDay();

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
  storage.setProgress(items, item);
  scheduleProgressSync();
  renderProgress();
  form.reset(); dateInput.value = dateKey;
});
renderProgress();

// Theme picker
const themeNames = { orange: 'Naranja', lila: 'Lila', verde: 'Verde', azul: 'Azul' };
const themeStatus = document.getElementById('themeStatus');
const themeArt = {
  lila: ['upper-body-sprite-lila.png', 'core-legs-sprite-lila.png', 'mobility-recovery-sprite-lila.png'],
  verde: ['upper-body-sprite-verde.png', 'core-legs-sprite-verde.png', 'mobility-recovery-sprite-verde.png'],
  azul: ['upper-body-sprite-azul.png', 'core-legs-sprite-azul.png', 'mobility-recovery-sprite-azul.png']
};
let themeStatusTimer;

async function prepareThemeArt(theme) {
  if (!themeArt[theme]) return;
  try {
    await Promise.all(themeArt[theme].map(async file => {
      const response = await fetch(`./assets/exercises/${file}`);
      if (!response.ok) throw new Error(`Theme asset unavailable: ${file}`);
    }));
    themeStatus.textContent = `Tema ${themeNames[theme]} listo también sin conexión.`;
  } catch {
    themeStatus.textContent = `Tema ${themeNames[theme]} aplicado. Las imágenes necesitan conexión la primera vez.`;
  }
}

document.querySelectorAll('input[name="appTheme"]').forEach(input => {
  input.addEventListener('change', async event => {
    if (!event.target.checked) return;
    clearTimeout(themeStatusTimer);
    const selectedTheme = applyTheme(event.target.value, true);
    themeStatus.textContent = `Aplicando tema ${themeNames[selectedTheme]}…`;
    await prepareThemeArt(selectedTheme);
    if (selectedTheme === 'orange') themeStatus.textContent = 'Tema Naranja aplicado.';
    themeStatusTimer = setTimeout(() => {
      themeStatus.textContent = '';
    }, 3500);
  });
});

// Account authentication. The session token stays in an HttpOnly cookie managed by the API.
const appShell = document.querySelector('.app-shell');
const authDialog = document.getElementById('authDialog');
const accountStatus = document.getElementById('accountStatus');
const accountAvatar = document.getElementById('accountAvatar');
const accountGuestActions = document.getElementById('accountGuestActions');
const accountUserActions = document.getElementById('accountUserActions');
const authMessage = document.getElementById('authMessage');
const loginForm = document.getElementById('loginForm');
const signupForm = document.getElementById('signupForm');
const loginTab = document.getElementById('loginTab');
const signupTab = document.getElementById('signupTab');
const localApiHost = location.protocol === 'http:' && location.port && location.port !== '3000';
const API_BASE = window.CALISTENIAPP_API_BASE || (localApiHost
  ? `${location.protocol}//${location.hostname}:3000/api/v1`
  : '/api/v1');
const SESSION_IDLE_MS = 30 * 60 * 1000;
let signedInUser = null;
let idleDeadline = 0;
let idleTimer;
let progressSyncTimer;
let progressSyncPromise;

async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
  } catch {
    const error = new Error('No se puede conectar con el servidor. Comprueba que la API esté encendida o desplegada.');
    error.code = 'NETWORK_ERROR';
    throw error;
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || 'No se pudo conectar con Calisteniapp.');
    error.status = response.status;
    error.code = payload?.error?.code;
    if (response.status === 401 && signedInUser && !['/auth/login', '/auth/signup', '/auth/me'].includes(path)) {
      lockApplication('Tu sesión ha caducado. Vuelve a iniciar sesión.');
    }
    throw error;
  }
  return payload;
}

function setAuthMessage(message = '', isError = false) {
  authMessage.textContent = message;
  authMessage.classList.toggle('error', isError);
}

function showAuthGate(mode = 'login', message = '', isError = false) {
  selectAuthMode(mode);
  setAuthMessage(message, isError);
  if (!authDialog.open) authDialog.showModal();
  document.body.classList.add('modal-open');
}

function clearIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = undefined;
  idleDeadline = 0;
}

function scheduleIdleLogout() {
  clearTimeout(idleTimer);
  if (!signedInUser || !idleDeadline) return;
  const remaining = idleDeadline - Date.now();
  if (remaining <= 0) {
    expireInactiveSession();
    return;
  }
  idleTimer = setTimeout(expireInactiveSession, remaining);
}

function recordUserActivity() {
  if (!signedInUser) return;
  idleDeadline = Date.now() + SESSION_IDLE_MS;
  scheduleIdleLogout();
}

function lockApplication(message = 'Inicia sesión para continuar.', apiUnavailable = false) {
  clearIdleTimer();
  renderAccount(null, apiUnavailable);
  document.body.classList.remove('auth-pending');
  document.body.classList.add('auth-locked');
  appShell.inert = true;
  appShell.setAttribute('aria-hidden', 'true');
  showAuthGate('login', message, Boolean(message));
}

function renderTrackedState() {
  renderTodayWorkout();
  water = storage.getWater(selectedDateKey);
  waterValue.textContent = water;
  renderProgress();
}

function operationForApi(operation) {
  const { id, key, ...payload } = operation;
  return payload;
}

async function synchronizeProgress(user = signedInUser, { initial = false, pull = false } = {}) {
  if (!user) return false;
  if (progressSyncPromise) return progressSyncPromise;
  progressSyncPromise = (async () => {
    try {
      accountStatus.textContent = `${user.email} · Sincronizando…`;
      if (initial && !storage.wasImportedFor(user.id)) {
        const imported = await apiRequest('/progress-state/import', {
          method: 'POST', body: JSON.stringify(storage.exportSnapshot())
        });
        storage.markImportedFor(user.id);
        if (!storage.getOutbox().length) storage.replaceRemoteState(imported.state);
      }

      const pending = storage.getOutbox();
      if (pending.length) {
        const synced = await apiRequest('/progress-state/operations', {
          method: 'POST', body: JSON.stringify({ operations: pending.map(operationForApi) })
        });
        storage.acknowledgeOutbox(pending.map(item => item.id));
        if (!storage.getOutbox().length) storage.replaceRemoteState(synced.state);
      } else if (pull || initial) {
        const remote = await apiRequest('/progress-state');
        storage.replaceRemoteState(remote.state);
      }

      renderTrackedState();
      accountStatus.textContent = `${user.email} · Progreso sincronizado`;
      return true;
    } catch (error) {
      if (signedInUser) accountStatus.textContent = `${user.email} · Pendiente de sincronizar`;
      return false;
    } finally {
      progressSyncPromise = null;
      if (signedInUser && storage.getOutbox().length && navigator.onLine) scheduleProgressSync(1200);
    }
  })();
  return progressSyncPromise;
}

function scheduleProgressSync(delay = 250) {
  if (!signedInUser) return;
  clearTimeout(progressSyncTimer);
  progressSyncTimer = setTimeout(() => synchronizeProgress(signedInUser), delay);
}

async function unlockApplication(user) {
  renderAccount(user);
  await synchronizeProgress(user, { initial: true, pull: true });
  document.body.classList.remove('auth-pending', 'auth-locked', 'modal-open');
  appShell.inert = false;
  appShell.removeAttribute('aria-hidden');
  if (authDialog.open) authDialog.close();
  recordUserActivity();
}

function expireInactiveSession() {
  if (!signedInUser) return;
  fetch(`${API_BASE}/auth/logout`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}'
  }).catch(() => {});
  lockApplication('Cerramos tu sesión tras 30 minutos de inactividad.');
}

function renderAccount(user, apiUnavailable = false) {
  signedInUser = user;
  accountGuestActions.hidden = Boolean(user);
  accountUserActions.hidden = !user;
  if (user) {
    const label = user.displayName || user.email;
    accountAvatar.textContent = label.trim().charAt(0).toUpperCase() || 'C';
    document.querySelector('.avatar').textContent = accountAvatar.textContent;
    document.getElementById('accountTitle').textContent = label;
    accountStatus.textContent = user.email;
    return;
  }
  accountAvatar.textContent = 'M';
  document.querySelector('.avatar').textContent = 'M';
  document.getElementById('accountTitle').textContent = 'Guarda tu progreso';
  accountStatus.textContent = apiUnavailable
    ? 'Servidor no disponible. Puedes seguir usando los datos guardados en este dispositivo.'
    : 'Inicia sesión o crea una cuenta para vincular tu progreso.';
}

function selectAuthMode(mode) {
  const isLogin = mode === 'login';
  loginForm.hidden = !isLogin;
  signupForm.hidden = isLogin;
  loginTab.setAttribute('aria-selected', String(isLogin));
  signupTab.setAttribute('aria-selected', String(!isLogin));
  document.getElementById('authDialogTitle').textContent = isLogin ? 'Iniciar sesión' : 'Crear cuenta';
  authMessage.textContent = '';
  authMessage.classList.remove('error');
  setTimeout(() => (isLogin ? document.getElementById('loginEmail') : document.getElementById('signupName')).focus(), 0);
}

function openAuth(mode) {
  showAuthGate(mode);
}

async function submitAuth(event, mode) {
  event.preventDefault();
  const activeForm = event.currentTarget;
  if (!activeForm.reportValidity()) return;
  const fields = Object.fromEntries(new FormData(activeForm));
  activeForm.setAttribute('aria-busy', 'true');
  authMessage.classList.remove('error');
  authMessage.textContent = mode === 'login' ? 'Comprobando tus datos…' : 'Creando tu cuenta segura…';
  try {
    const payload = await apiRequest(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(fields) });
    await unlockApplication(payload.user);
    activeForm.reset();
  } catch (error) {
    setAuthMessage(error.message, true);
  } finally {
    activeForm.removeAttribute('aria-busy');
  }
}

document.getElementById('openLoginBtn').addEventListener('click', () => openAuth('login'));
document.getElementById('openSignupBtn').addEventListener('click', () => openAuth('signup'));
loginTab.addEventListener('click', () => selectAuthMode('login'));
signupTab.addEventListener('click', () => selectAuthMode('signup'));
loginForm.addEventListener('submit', event => submitAuth(event, 'login'));
signupForm.addEventListener('submit', event => submitAuth(event, 'signup'));
authDialog.addEventListener('cancel', event => {
  if (!signedInUser) event.preventDefault();
});
authDialog.addEventListener('close', () => {
  if (!signedInUser) {
    showAuthGate('login', authMessage.textContent, authMessage.classList.contains('error'));
    return;
  }
  document.body.classList.remove('modal-open');
});
authDialog.addEventListener('click', event => {
  if (event.target === authDialog && signedInUser) authDialog.close();
});
document.getElementById('logoutBtn').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  accountStatus.textContent = 'Cerrando sesión…';
  try {
    await apiRequest('/auth/logout', { method: 'POST', body: '{}' });
    lockApplication('Has cerrado sesión correctamente.');
  } catch (error) {
    lockApplication('La sesión se cerró en este dispositivo. No se pudo contactar con el servidor.', true);
  } finally {
    event.currentTarget.disabled = false;
  }
});

apiRequest('/auth/me')
  .then(payload => unlockApplication(payload.user))
  .catch(error => lockApplication(
    error.status === 401 ? 'Inicia sesión o crea una cuenta para continuar.' : 'No se pudo conectar con el servidor. Puedes introducir tus datos cuando vuelva a estar disponible.',
    error.status !== 401
  ));

['pointerdown', 'keydown', 'touchstart'].forEach(eventName => {
  document.addEventListener(eventName, recordUserActivity, { passive: true });
});
document.addEventListener('visibilitychange', () => {
  if (!signedInUser || document.visibilityState !== 'visible') return;
  if (Date.now() >= idleDeadline) expireInactiveSession();
  else {
    scheduleIdleLogout();
    synchronizeProgress(signedInUser, { pull: true });
  }
});
window.addEventListener('online', () => synchronizeProgress(signedInUser, { pull: true }));

// Fullscreen mode
const fullscreenBtn = document.getElementById('fullscreenBtn');
const fullscreenBtnLabel = document.getElementById('fullscreenBtnLabel');
const fullscreenStatus = document.getElementById('fullscreenStatus');
const isMobileDevice = navigator.userAgentData?.mobile ?? /Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent);
const canRequestFullscreen = Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
let fullscreenHistoryArmed = false;
let cleaningFullscreenHistory = false;
let lastFullscreenBack = 0;
let fullscreenStatusTimer;

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function showFullscreenStatus(message, persist = false) {
  clearTimeout(fullscreenStatusTimer);
  fullscreenStatus.textContent = message;
  if (!persist && message) {
    fullscreenStatusTimer = setTimeout(() => {
      fullscreenStatus.textContent = '';
    }, 2600);
  }
}

function armFullscreenHistory() {
  if (!isMobileDevice || fullscreenHistoryArmed) return;
  history.pushState({ ...(history.state || {}), calistheniaFullscreenGuard: true }, '', location.href);
  fullscreenHistoryArmed = true;
}

function updateFullscreenControl() {
  const active = Boolean(fullscreenElement());
  fullscreenBtn.setAttribute('aria-pressed', String(active));
  fullscreenBtnLabel.textContent = active ? 'Quitar pantalla completa' : 'Ver en pantalla completa';

  if (active) {
    armFullscreenHistory();
    showFullscreenStatus(isMobileDevice ? 'Pulsa Atrás dos veces para salir.' : 'Pulsa Escape para salir.', true);
    return;
  }

  if (fullscreenHistoryArmed && history.state?.calistheniaFullscreenGuard) {
    cleaningFullscreenHistory = true;
    history.back();
  }
  fullscreenHistoryArmed = false;
  lastFullscreenBack = 0;
  showFullscreenStatus('');
}

async function enterFullscreen() {
  if (document.documentElement.requestFullscreen) {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } else {
    await document.documentElement.webkitRequestFullscreen();
  }
}

async function exitFullscreen() {
  if (document.exitFullscreen) {
    await document.exitFullscreen();
  } else if (document.webkitExitFullscreen) {
    await document.webkitExitFullscreen();
  }
}

fullscreenBtn.addEventListener('click', async () => {
  try {
    if (fullscreenElement()) await exitFullscreen();
    else await enterFullscreen();
  } catch {
    showFullscreenStatus('El navegador no permitió activar la pantalla completa.');
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !fullscreenElement()) return;
  exitFullscreen().catch(() => showFullscreenStatus('No se pudo salir automáticamente. Usa el botón de pantalla completa.'));
});

window.addEventListener('popstate', () => {
  if (cleaningFullscreenHistory) {
    cleaningFullscreenHistory = false;
    return;
  }
  if (!isMobileDevice || !fullscreenElement()) return;

  const now = Date.now();
  if (now - lastFullscreenBack <= 2200) {
    fullscreenHistoryArmed = false;
    exitFullscreen().catch(() => showFullscreenStatus('No se pudo salir automáticamente. Usa el botón de pantalla completa.'));
    return;
  }

  lastFullscreenBack = now;
  fullscreenHistoryArmed = false;
  armFullscreenHistory();
  showFullscreenStatus('Pulsa Atrás otra vez para salir.');
});

document.addEventListener('fullscreenchange', updateFullscreenControl);
document.addEventListener('webkitfullscreenchange', updateFullscreenControl);

if (!canRequestFullscreen) {
  fullscreenBtn.disabled = true;
  fullscreenBtnLabel.textContent = 'Pantalla completa no compatible';
  showFullscreenStatus('Instala la PWA para usarla sin la barra del navegador.', true);
}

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
