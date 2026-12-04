/*
 * i18n — i18next (vendored, vendor/i18next.js) with pt-BR (default) and en resources.
 * Language: ?lang=en|pt, else the browser language (pt* → pt-BR, anything else → en).
 * The keeper's English lines are the MSX ROM text (bank 11, ROM+0x1703A); pt-BR is a translation.
 */
import i18next from '../vendor/i18next.js';

const resources = {
  'pt-BR': {
    translation: {
      shop: {
        title: '--- ESCAMBO ---',
        good: {
          greet: 'POSSO AJUDAR? LEVE O QUE QUISER.',
          bye: 'MUITO OBRIGADO. VOLTE SEMPRE!',
        },
        grim: {
          greet: 'EI, VOCÊ! TEM QUE COMPRAR ALGUMA COISA DE MIM!!',
          bye: 'COMPRE MAIS! ESPERE! DROGA!!',
        },
        item: {
          shoes: 'BOTAS VELOZES',
          propeller: 'CHAPÉU-HÉLICE',
          gun: 'PISTOLA',
          bell: 'SINO',
          feather: 'PENA DOURADA',
          end: 'SAIR',
        },
        desc: {
          shoes: 'velocidade máxima maior',
          propeller: 'pulo mais alto · segure para subir mais',
          gun: 'atira para a frente · tecla M / botão B',
          bell: 'toca 3 vezes antes do buraco de warp',
          feather: 'direção no ar durante o pulo',
          end: 'voltar para a trilha',
        },
        owned: 'JÁ É SEU',
        noFish: 'FALTAM {{n}} PEIXES',
        noFish_one: 'FALTA 1 PEIXE',
        help: '← → escolher · ESPAÇO / A comprar',
        endSign: 'SAIR',
        fish: 'peixes',
      },
      hud: { items: 'ITENS' },
      toast: {
        climb: 'ESPAÇO para sair!',
        bell: 'DING! DING! DING!',
      },
      title: {
        push: 'PRESSIONE ESPAÇO',
        pushTouch: 'TOQUE NA TELA',
        splash: 'Tecle algo para começar',
        map: { time: 'TEMPO', dist: 'DIST', stage: 'FASE', lives: 'VIDAS', start: 'PARTIDA', goal: 'CHEGADA' },
        splashTouch: 'Toque para começar',
        loading: 'CARREGANDO…',
        copy: '©KONAMI 1986',
      },
      credits: {
        title: 'CRÉDITOS',
        forestPath: 'Fase 1 (Realista): "Forest Path" — Solar Beard (álbum 40 years of Penguin Adventure), usada com permissão',
      },
    },
  },
  en: {
    translation: {
      shop: {
        title: '---BARTER---',
        good: {
          greet: 'MAY I HELP YOU? GET WHATEVER YOU LIKE.',
          bye: 'THANK YOU VERY MUCH. SEE YOU AGAIN!',
        },
        grim: {
          greet: 'HEY YOU! YOU MUST BUY SOMETHING FROM ME!!',
          bye: 'BUY MORE! WAIT! DAMN IT!!',
        },
        item: {
          shoes: 'SPEED BOOTS',
          propeller: 'PROPELLER HAT',
          gun: 'GUN',
          bell: 'BELL',
          feather: 'GOLDEN FEATHER',
          end: 'END',
        },
        desc: {
          shoes: 'higher top speed',
          propeller: 'higher jump · hold to go higher',
          gun: 'shoots forward · M key / B button',
          bell: 'rings 3 times before the warp hole',
          feather: 'steer in mid-air',
          end: 'back to the trail',
        },
        owned: 'ALREADY YOURS',
        noFish: '{{n}} MORE FISH NEEDED',
        noFish_one: '1 MORE FISH NEEDED',
        help: '← → choose · SPACE / A buy',
        endSign: 'END',
        fish: 'fish',
      },
      hud: { items: 'ITEMS' },
      toast: {
        climb: 'SPACE to climb out!',
        bell: 'DING! DING! DING!',
      },
      title: {
        push: 'PUSH SPACE KEY',
        pushTouch: 'TOUCH THE SCREEN',
        splash: 'Press any key to start',
        map: { time: 'TIME', dist: 'DIST', stage: 'STAGE', lives: 'LIVES', start: 'START', goal: 'GOAL' },
        splashTouch: 'Touch to start',
        loading: 'LOADING…',
        copy: '©KONAMI 1986',
      },
      credits: {
        title: 'CREDITS',
        forestPath: 'Stage 1 (Realistic): "Forest Path" — Solar Beard (album 40 years of Penguin Adventure), used with permission',
      },
    },
  },
};

function pickLang() {
  let q = null;
  try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { /* no location */ }
  const src = (q || (typeof navigator !== 'undefined' && navigator.language) || 'pt-BR').toLowerCase();
  return src.startsWith('pt') ? 'pt-BR' : 'en';
}

const lng = pickLang();
i18next.init({
  lng,
  fallbackLng: 'pt-BR',
  resources,
  initAsync: false,
  initImmediate: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export const t = (key, opts) => i18next.t(key, opts);
export const lang = () => i18next.language;
export const isEnglish = () => i18next.language === 'en';

/** Fill static chrome that lives outside the shop (title prompt, overlay credit, etc.). */
export function applyStaticUi() {
  const map = {
    'overlay-credit': 'credits.forestPath',
    'title-push-text': 'title.push',
    'title-copy': 'title.copy',
  };
  for (const [id, key] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.textContent = t(key);
  }
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const push = document.getElementById('title-push-text');
  if (push) {
    push.dataset.key = t('title.push');
    push.dataset.touch = t('title.pushTouch');
    if (coarse) push.textContent = push.dataset.touch;
  }
  document.querySelectorAll('#stagemap [data-k]').forEach((el) => { el.textContent = t('title.map.' + el.dataset.k); });
  const sp = document.getElementById('splash-text');
  if (sp) sp.textContent = t(coarse ? 'title.splashTouch' : 'title.splash');
  const ld = document.getElementById('title-loading-text');
  if (ld) ld.textContent = t('title.loading');
}
if (typeof document !== 'undefined' && document.getElementById('title-push-text')) applyStaticUi();

export default i18next;
