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
export default i18next;
